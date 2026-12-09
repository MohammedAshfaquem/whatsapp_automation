import io
import json
import base64
import shutil
import wave
from contextlib import contextmanager
from datetime import timedelta
from unittest.mock import patch, Mock
import pytest
from django.db import connection
from django.test import Client
from django.utils import timezone
from django.core.files.storage import default_storage
from apps.chatbot.models import Customer, Conversation, Message
from apps.whatsapp.models import WhatsAppConfig, WhatsAppDelivery
from apps.whatsapp.delivery import dispatch
from apps.whatsapp.voice import prepare_voice, resolve_spoken_choice
from apps.whatsapp.speech import spoken_text, encode_opus, synthesize
from tests.test_release3_platform_and_ops import r3_env

pytestmark = pytest.mark.django_db


@pytest.fixture
def queued(r3_env):
    tenant = r3_env['t1']
    customer = Customer.objects.create(tenant=tenant,phone_number='+919998887776',last_whatsapp_event_at=timezone.now())
    conversation = Conversation.objects.create(tenant=tenant,customer=customer,channel='WHATSAPP')
    message = Message.objects.create(conversation=conversation,direction='OUTBOUND',sender_type='BOT',message_text='How can I help?')
    return WhatsAppDelivery.objects.create(tenant=tenant,dedup_key='reply:voice-test',recipient_phone=customer.phone_number,
        payload={'sender_type':'BOT','conversation_id':conversation.pk,'outbound_message_id':message.pk,
            'text':message.message_text,'ai_voice_eligible':True})


def enable(record):
    WhatsAppConfig.objects.filter(tenant=record.tenant).update(voice_mode_enabled=True)


def test_default_off_sends_normal_text_without_tts(queued):
    with patch('apps.whatsapp.voice.synthesize') as tts,patch('apps.whatsapp.delivery.WhatsAppClient.send_text_message',return_value=(True,'wamid.text')) as text:
        assert dispatch(queued.pk)
    tts.assert_not_called()
    text.assert_called_once()


def test_enabled_sends_audio_only_once_and_persists_private_media(queued):
    enable(queued)
    with patch('apps.whatsapp.voice.synthesize',return_value=b'OggS-test-audio') as tts, \
         patch('apps.whatsapp.delivery.WhatsAppClient.upload_media',return_value=(True,'123')) as upload, \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_media_message',return_value=(True,'wamid.audio')) as audio, \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_text_message') as text, \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_interactive_options') as options:
        assert dispatch(queued.pk)
        assert dispatch(queued.pk)
    tts.assert_called_once()
    audio.assert_called_once()
    text.assert_not_called()
    options.assert_not_called()
    assert upload.call_args.args[0] == b'OggS-test-audio'
    assert audio.call_args.args[1] == 'audio'
    message = Message.objects.get(pk=queued.payload['outbound_message_id'])
    assert message.message_text == 'How can I help?'
    assert message.media_mime == 'audio/ogg'
    assert default_storage.exists(message.media_key)
    assert message.media_key.startswith(f'inbox_media/{queued.tenant_id}/')


def test_generation_failure_never_falls_back_to_text_and_retries_are_bounded(queued):
    enable(queued)
    with patch('apps.whatsapp.voice.synthesize',side_effect=RuntimeError('private key should not be logged')) as tts, \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_text_message') as text:
        for _ in range(4):
            assert not dispatch(queued.pk)
    queued.refresh_from_db()
    assert queued.voice_attempts == 3 and queued.status == 'BLOCKED'
    assert queued.attempts == 0 and not queued.quota_reserved
    assert 'private key' not in queued.last_error
    assert tts.call_count == 3
    text.assert_not_called()


def test_retry_reuses_audio_after_conclusive_upload_failure(queued):
    enable(queued)
    with patch('apps.whatsapp.voice.synthesize',return_value=b'OggS-audio') as tts, \
         patch('apps.whatsapp.delivery.WhatsAppClient.upload_media',side_effect=[(False,'provider rejected upload'),(True,'123')]), \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_media_message',return_value=(True,'wamid.audio')):
        assert not dispatch(queued.pk)
        assert dispatch(queued.pk)
    tts.assert_called_once()


def test_disable_before_dispatch_uses_text_not_cached_audio(queued):
    enable(queued)
    with patch('apps.whatsapp.voice.synthesize',return_value=b'OggS-audio'):
        assert prepare_voice(queued.pk)
    WhatsAppConfig.objects.filter(tenant=queued.tenant).update(voice_mode_enabled=False)
    with patch('apps.whatsapp.delivery.WhatsAppClient.send_text_message',return_value=(True,'wamid.text')) as text, \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_media_message') as audio:
        assert dispatch(queued.pk)
    text.assert_called_once()
    audio.assert_not_called()


def test_takeover_during_tts_suppresses_audio_and_text(queued):
    enable(queued)
    def tts(payload):
        Conversation.objects.filter(pk=payload['conversation_id']).update(status='HUMAN_HANDOVER')
        return b'OggS-audio'
    with patch('apps.whatsapp.voice.synthesize',side_effect=tts), \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_media_message') as audio, \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_text_message') as text:
        assert not dispatch(queued.pk)
    queued.refresh_from_db()
    assert queued.status == 'BLOCKED'
    audio.assert_not_called()
    text.assert_not_called()


@pytest.mark.parametrize('legacy',[True,False])
def test_old_deliveries_and_staff_replies_are_not_converted(queued,legacy):
    enable(queued)
    if legacy:
        queued.payload.pop('ai_voice_eligible')
    else:
        queued.payload['sender_type'] = 'HUMAN'
        Conversation.objects.filter(pk=queued.payload['conversation_id']).update(status='HUMAN_HANDOVER')
    queued.save()
    with patch('apps.whatsapp.voice.synthesize') as tts,patch('apps.whatsapp.delivery.WhatsAppClient.send_text_message',return_value=(True,'wamid.text')):
        assert dispatch(queued.pk)
    tts.assert_not_called()


def test_active_preparation_lease_prevents_second_tts(queued):
    enable(queued)
    queued.voice_started_at = timezone.now()
    queued.save()
    with patch('apps.whatsapp.voice.synthesize') as tts:
        assert not prepare_voice(queued.pk)
    tts.assert_not_called()


def test_tenant_mismatch_cannot_attach_voice_to_another_message(queued,r3_env):
    enable(queued)
    other = Customer.objects.create(tenant=r3_env['t2'],phone_number='+919998887775')
    conversation = Conversation.objects.create(tenant=r3_env['t2'],customer=other,channel='WHATSAPP')
    message = Message.objects.create(conversation=conversation,direction='OUTBOUND',sender_type='BOT',message_text='private')
    queued.payload['outbound_message_id'] = message.pk
    queued.save()
    with patch('apps.whatsapp.voice.synthesize') as tts:
        assert not prepare_voice(queued.pk)
    tts.assert_not_called()


def test_exact_spoken_menu_choice_without_guessing(queued):
    enable(queued)
    message = Message.objects.get(pk=queued.payload['outbound_message_id'])
    message.response_data = {'options':[{'id':'customer_type_new','title':'New Customer'},{'id':'set_lang_en','title':'English'}]}
    message.save()
    assert resolve_spoken_choice('I choose New customer.',message.conversation) == 'customer_type_new'
    assert resolve_spoken_choice('Maybe I am a new customer?',message.conversation) == 'Maybe I am a new customer?'
    assert resolve_spoken_choice('English.',message.conversation) == 'set_lang_en'


@pytest.mark.parametrize('audio',[False,True])
def test_menu_choice_routes_from_voice_or_text_and_preserves_original(queued,audio):
    from apps.chatbot.conversation_service import ConversationService
    enable(queued)
    previous = Message.objects.get(pk=queued.payload['outbound_message_id'])
    previous.response_data = {'options':[{'id':'customer_type_new','title':'New Customer'}]}
    previous.save()
    def understand(message):
        message.audio_transcript = 'New customer.'
        message.save(update_fields=['audio_transcript'])
        return message.audio_transcript
    raw = '[attachment:audio]' if audio else 'New customer.'
    with patch('apps.chatbot.audio.understand_voice',side_effect=understand):
        reply = ConversationService.process_message(queued.recipient_phone,raw,tenant=queued.tenant,
            channel='WHATSAPP',external_message_id='wamid.choice',
            external_media={'media_type':'audio'} if audio else None)
    assert any(o['id']=='set_lang_new_en' for o in reply['options'])
    assert Message.objects.get(external_message_id='wamid.choice').message_text == raw


def test_narration_includes_choice_titles_without_internal_ids():
    text = spoken_text({'text':'Choose your language.','options':[{'id':'set_lang_en','title':'English'}]})
    assert 'English' in text and 'set_lang_en' not in text


def test_voice_setting_is_tenant_scoped_and_preserves_verified_connection(r3_env):
    client = Client()
    client.force_login(r3_env['owner1'])
    config = WhatsAppConfig.objects.get(tenant=r3_env['t1'])
    config.connection_verified_at = timezone.now()
    config.save()
    before = config.connection_verified_at
    values = client.get('/api/settings/whatsapp/').json()
    assert values['voice_mode_enabled'] is False
    payload = {'phone_number_id':config.phone_number_id,'business_account_id':config.business_account_id,
        'is_enabled':config.is_enabled,'voice_mode_enabled':True}
    assert client.post('/api/settings/whatsapp/',json.dumps(payload),content_type='application/json').status_code == 200
    config.refresh_from_db()
    assert config.voice_mode_enabled and config.connection_verified_at == before
    assert not WhatsAppConfig.objects.filter(tenant=r3_env['t2'],voice_mode_enabled=True).exists()
    payload['voice_mode_enabled'] = 'false'
    assert client.post('/api/settings/whatsapp/',json.dumps(payload),content_type='application/json').status_code == 400
    client.force_login(r3_env['staff1'])
    payload['voice_mode_enabled'] = False
    assert client.post('/api/settings/whatsapp/',json.dumps(payload),content_type='application/json').status_code == 403


@pytest.mark.django_db(transaction=True)
def test_tts_runs_outside_delivery_database_locks(queued):
    enable(queued)
    def tts(payload):
        assert not connection.in_atomic_block
        return b'OggS-audio'
    with patch('apps.whatsapp.voice.synthesize',side_effect=tts), \
         patch('apps.whatsapp.delivery.WhatsAppClient.upload_media',return_value=(True,'123')), \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_media_message',return_value=(True,'wamid.audio')):
        assert dispatch(queued.pk)


def wav_sample():
    stream = io.BytesIO()
    with wave.open(stream,'wb') as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(24000)
        output.writeframes(b'\x00\x00'*24000)
    return stream.getvalue()


def test_real_opus_encoder_when_available():
    if not shutil.which('ffmpeg'):
        pytest.skip('ffmpeg checked in production Docker image')
    data = encode_opus(wav_sample())
    assert data.startswith(b'OggS') and b'OpusHead' in data[:256]


@pytest.mark.parametrize('data',[b'',b'not a wav'])
def test_invalid_generated_audio_is_rejected(data):
    with pytest.raises((ValueError,wave.Error,EOFError)):
        encode_opus(data)


def test_synthesis_uses_verbatim_transcript_and_validated_audio_only(settings):
    settings.GEMINI_API_KEY = 'fake-test-key'
    response = Mock()
    result = {'steps':[{'type':'model_output','content':[{'type':'audio','mime_type':'audio/wav',
        'data':base64.b64encode(wav_sample()).decode()}]}]}
    response.iter_bytes.return_value = [json.dumps(result).encode()]
    client = Mock()
    @contextmanager
    def streaming(*args,**kwargs):
        yield response
    client.stream.side_effect = streaming
    context = Mock()
    context.__enter__ = Mock(return_value=client)
    context.__exit__ = Mock(return_value=False)
    with patch('apps.whatsapp.speech.httpx.Client',return_value=context),patch('apps.whatsapp.speech.encode_opus',return_value=b'Opus') as encode:
        assert synthesize({'text':'How can I help?'}) == b'Opus'
    encode.assert_called_once_with(wav_sample())
    body = client.stream.call_args.kwargs['json']
    assert body['input'][0]['content'][0]['text'] == 'How can I help?'
    assert body['response_format'] == {'type':'audio'}


def test_uncertain_audio_delivery_is_never_retried_as_text(queued):
    enable(queued)
    with patch('apps.whatsapp.voice.synthesize',return_value=b'OggS-audio') as tts, \
         patch('apps.whatsapp.delivery.WhatsAppClient.upload_media',return_value=(True,'123')), \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_media_message',return_value=(False,'Uncertain delivery: timeout')) as audio, \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_text_message') as text:
        assert not dispatch(queued.pk)
        assert not dispatch(queued.pk)
    queued.refresh_from_db()
    assert queued.status == 'UNKNOWN'
    tts.assert_called_once()
    audio.assert_called_once()
    text.assert_not_called()
