from unittest.mock import patch, Mock
import json
import pytest
from django.core.files.storage import default_storage
from django.core.files.base import ContentFile
from apps.chatbot.models import Customer, Conversation, Message
from apps.chatbot.conversation_service import ConversationService
from apps.chatbot.gemini_service import GeminiChatService
from apps.chatbot.handlers import image, video, services
from apps.chatbot.reply_policy import safe_ai_reply, safe_context_reply, has_foreign_script, normalize_language
from apps.bookings.models import BookingSession, BookingStep
from apps.tenants.models import Tenant

pytestmark = pytest.mark.django_db


@pytest.fixture
def clip(settings):
    settings.BUSINESS_INDUSTRY = 'it'
    settings.GEMINI_API_KEY = 'fake-test-key'
    tenant = Tenant.objects.create(name='Video test',slug='video-test')
    customer = Customer.objects.create(tenant=tenant,phone_number='+919998887776',preferred_language='ml')
    conversation = Conversation.objects.create(tenant=tenant,customer=customer,channel='WHATSAPP')
    message = Message.objects.create(conversation=conversation,direction='INBOUND',
        message_text='[attachment:video]',media_type='video',media_mime='video/mp4',media_size=5)
    message.media_key = default_storage.save(f'inbox_media/{tenant.pk}/{conversation.pk}/{message.pk}/clip.mp4',ContentFile(b'video'))
    message.save()
    return message


@pytest.mark.parametrize('language,expected',[('ml','manglish'),('hi','en'),('ar','en'),('manglish','manglish'),('en','en')])
def test_supported_reply_languages_only(clip,language,expected):
    assert normalize_language(language) == expected


@pytest.mark.parametrize('text',['سمجھ رہی ہوں','മലയാളം','हिन्दी'])
def test_disallowed_scripts_never_returned(text):
    assert has_foreign_script(text)
    assert not has_foreign_script(safe_ai_reply(text))


def test_short_reply_and_no_unrequested_offer():
    assert len(safe_ai_reply('A sentence. ' * 100).split()) <= 80
    assert '₹' not in safe_context_reply('Our active offer starts at ₹3,499.','Did you understand me?')
    assert '₹3,499' in safe_context_reply('The listed price is ₹3,499.','What is the price?')


def test_image_has_no_catalog_or_old_offer_context(clip):
    with patch('apps.whatsapp.whatsapp_client.WhatsAppClient.download_image',return_value=(b'photo','image/jpeg')), \
         patch.object(GeminiChatService,'generate_reply',return_value='I can see a salon poster. What would you like help with?') as generate:
        answer = image.generate_reply('[attachment:image]','123',clip.conversation)
    assert len(answer.split()) < 30
    prompt = json.loads(generate.call_args.args[0])
    assert prompt['customer_caption'] == ''
    assert 'PRICING' not in generate.call_args.args[0]
    assert 'Never guess' in generate.call_args.kwargs['system_instruction']


@pytest.mark.parametrize('reply',['Our sale package costs ₹3,499.','نعم فهمت','Our special offer is a website.'])
def test_unrequested_image_sales_or_other_script_is_blocked(clip,reply):
    with patch('apps.whatsapp.whatsapp_client.WhatsAppClient.download_image',return_value=(b'photo','image/jpeg')), \
         patch.object(GeminiChatService,'generate_reply',return_value=reply):
        assert image.generate_reply('[attachment:image]','123',clip.conversation) == 'I received your photo. What would you like help with?'


def test_video_reaches_gemini_with_private_bytes_and_caption(clip):
    clip.message_text += '\nWhat happens in this clip?'
    with patch.object(GeminiChatService,'generate_reply',return_value='The clip shows a game screen and people reacting.') as generate:
        reply = video.generate_reply(clip,clip.conversation)
    assert 'game screen' in reply
    assert generate.call_args.kwargs['video_bytes'] == b'video'
    assert generate.call_args.kwargs['mime_type'] == 'video/mp4'
    assert 'What happens in this clip?' in generate.call_args.args[0]
    clip.refresh_from_db()
    assert clip.message_text == '[attachment:video]'


@pytest.mark.parametrize('failure',['wrong-prefix','oversize','unsupported','provider','missing-file'])
def test_video_failure_is_safe(clip,failure):
    if failure == 'wrong-prefix': clip.media_key = 'inbox_media/another-tenant/clip.mp4'
    if failure == 'oversize': clip.media_size = video.MAX_VIDEO_BYTES+1
    if failure == 'unsupported': clip.media_mime = 'text/html'
    if failure == 'missing-file': default_storage.delete(clip.media_key)
    with patch.object(GeminiChatService,'generate_reply',return_value=None) as generate:
        assert video.generate_reply(clip,clip.conversation) == video.UNAVAILABLE
    if failure != 'provider': generate.assert_not_called()


@pytest.mark.parametrize('human',[False,True])
def test_video_routes_once_preserves_booking_and_human_silence(clip,human):
    conversation = clip.conversation
    if human:
        conversation.status = 'HUMAN_HANDOVER'
        conversation.save()
    session = BookingSession.objects.create(conversation=conversation,tenant=conversation.tenant,step=BookingStep.NAME)
    answer = 'I can see a short game clip. What would you like help with?'
    with patch('apps.chatbot.handlers.video.generate_reply',return_value=answer) as generate:
        kwargs = dict(phone_number=conversation.customer.phone_number,message_text='[attachment:video]',
            channel='WHATSAPP',tenant=conversation.tenant,external_message_id='wamid.video-new',
            external_media={'media_type':'video','media_provider_id':'123'})
        first = ConversationService.process_message(**kwargs)
        assert ConversationService.process_message(**kwargs) == first
    assert first['reply'] == ('' if human else answer)
    assert generate.call_count == (0 if human else 1)
    session.refresh_from_db()
    assert session.step == BookingStep.NAME and session.data == {}
    assert Message.objects.filter(external_message_id='wamid.video-new').count() == 1


def test_old_language_choices_normalize_without_history_changes(clip):
    old_text = clip.message_text
    reply = ConversationService.process_message(clip.conversation.customer.phone_number,'set_lang_ml',tenant=clip.conversation.tenant)
    clip.conversation.customer.refresh_from_db()
    assert clip.conversation.customer.preferred_language == 'manglish'
    assert not has_foreign_script(reply['reply'])
    assert all(x['id'].endswith(('_en','_manglish')) for x in services.language_menu(clip.conversation).options)
    clip.refresh_from_db()
    assert clip.message_text == old_text


def test_wrong_script_transcript_is_rejected_instead_of_guessed():
    with patch.object(GeminiChatService,'generate_reply',return_value=json.dumps({'transcript':'سمجھ رہی ہوں'})):
        assert GeminiChatService.transcribe_audio(b'voice','audio/ogg') is None


def test_video_provider_uses_bounded_longer_deadline_and_inline_video(clip):
    client = Mock()
    client.models.generate_content.return_value.text = 'The clip shows a game screen.'
    with patch.object(GeminiChatService,'_get_client',return_value=client):
        assert GeminiChatService.generate_reply('Describe the clip',video_bytes=b'video',mime_type='video/mp4') == 'The clip shows a game screen.'
    args = client.models.generate_content.call_args.kwargs
    assert args['config'].http_options.timeout == 60000
    from django.conf import settings
    assert args['model'] == settings.GEMINI_VIDEO_MODEL
    assert args['contents'][1].inline_data.mime_type == 'video/mp4'
    assert args['contents'][1].inline_data.data == b'video'


def test_text_keeps_the_configured_chat_model(clip,settings):
    settings.GEMINI_CHAT_MODEL = 'configured-chat-model'
    client = Mock()
    client.models.generate_content.return_value.text = 'How can I help?'
    with patch.object(GeminiChatService,'_get_client',return_value=client):
        assert GeminiChatService.generate_reply('Hello') == 'How can I help?'
    assert client.models.generate_content.call_args.kwargs['model'] == 'configured-chat-model'
