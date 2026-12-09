import json
from unittest.mock import patch

import pytest
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage

from apps.chatbot.audio import understand_voice, MAX_AUDIO_BYTES
from apps.chatbot.gemini_service import GeminiChatService
from apps.chatbot.conversation_service import ConversationService
from apps.chatbot.models import Message, Customer, Conversation
from apps.chatbot.turn_preparation import PreparedTurn
from apps.tenants.models import Tenant

pytestmark = pytest.mark.django_db


@pytest.fixture
def voice(settings):
    settings.GEMINI_API_KEY = 'test-not-a-real-key'
    tenant = Tenant.objects.create(name='Voice', slug='voice')
    customer = Customer.objects.create(tenant=tenant, phone_number='+919999777666')
    conversation = Conversation.objects.create(tenant=tenant, customer=customer, channel='WHATSAPP')
    message = Message.objects.create(conversation=conversation, direction='INBOUND',
        message_text='[attachment:audio]', media_type='audio', media_mime='audio/ogg; codecs=opus')
    message.media_key = default_storage.save(
        f'inbox_media/{tenant.pk}/{conversation.pk}/{message.pk}/voice.ogg', ContentFile(b'voice bytes'))
    message.media_size = 11
    message.save()
    return message


def test_transcript_is_cached_and_original_is_preserved(voice):
    with patch.object(GeminiChatService, 'transcribe_audio', return_value='എനിക്ക് ഒരു website വേണം') as transcribe:
        assert understand_voice(voice) == 'എനിക്ക് ഒരു website വേണം'
        assert understand_voice(voice) == 'എനിക്ക് ഒരു website വേണം'
    transcribe.assert_called_once_with(b'voice bytes', 'audio/ogg')
    voice.refresh_from_db()
    assert voice.message_text == '[attachment:audio]'
    assert default_storage.exists(voice.media_key)


@pytest.mark.parametrize('raw,expected', [(json.dumps({'transcript':'I need a website'}), 'I need a website'),
    ('{"transcript":""}', ''), ('not json', None), ('[]', None), ('{"transcript":4}', None),
    (json.dumps({'transcript':'x' * 4001}), None)])
def test_transcription_requires_valid_structured_response(raw, expected):
    with patch.object(GeminiChatService, 'generate_reply', return_value=raw) as generate:
        assert GeminiChatService.transcribe_audio(b'voice', 'audio/ogg') == expected
    assert generate.call_args.kwargs['audio_bytes'] == b'voice'
    assert 'Do not answer' in generate.call_args.kwargs['system_instruction']


@pytest.mark.parametrize('failure', ['oversize', 'wrong-tenant', 'unsupported', 'unavailable'])
def test_audio_failure_does_not_change_original(voice, failure):
    if failure == 'oversize': voice.media_size = MAX_AUDIO_BYTES + 1
    if failure == 'wrong-tenant': voice.media_key = 'inbox_media/other/voice.ogg'
    if failure == 'unsupported': voice.media_mime = 'application/pdf'
    with patch.object(GeminiChatService, 'transcribe_audio', return_value=None) as transcribe:
        assert understand_voice(voice) is None
    if failure != 'unavailable': transcribe.assert_not_called()
    assert voice.message_text == '[attachment:audio]'


@pytest.mark.parametrize('human', [False, True])
def test_voice_routes_transcript_once_but_human_handover_stays_silent(voice, human):
    conversation = voice.conversation
    if human:
        conversation.status = 'HUMAN_HANDOVER'
        conversation.save()
    with patch('apps.chatbot.audio.understand_voice') as understand, \
         patch('apps.chatbot.conversation_service.ConversationMemory.prepare'), \
         patch('apps.chatbot.conversation_service.prepare_turn', return_value=PreparedTurn(text_reply='We can help with your website.')) as prepare:
        def transcribe(message):
            message.audio_transcript = 'I need a website for my company'
            message.save(update_fields=['audio_transcript'])
            return message.audio_transcript
        understand.side_effect = transcribe
        kwargs = dict(phone_number=conversation.customer.phone_number, message_text='[attachment:audio]',
            tenant=conversation.tenant, channel='WHATSAPP', external_message_id='wamid.voice-new',
            external_media={'media_type':'audio', 'media_provider_id':'123'})
        first = ConversationService.process_message(**kwargs)
        second = ConversationService.process_message(**kwargs)
    assert first == second
    incoming = Message.objects.get(external_message_id='wamid.voice-new')
    assert incoming.message_text == '[attachment:audio]'
    if human:
        understand.assert_not_called()
        assert not Message.objects.filter(conversation=conversation, direction='OUTBOUND').exists()
    else:
        understand.assert_called_once()
        assert prepare.call_args.args[0] == 'I need a website for my company'
        assert incoming.audio_transcript == 'I need a website for my company'
