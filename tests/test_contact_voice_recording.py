import json
import shutil
import subprocess
from unittest.mock import patch
import pytest
from django.test import Client
from django.core.files.storage import default_storage
from django.core.files.uploadedfile import SimpleUploadedFile
from apps.chatbot.models import Customer, Conversation, Message
from apps.whatsapp.models import WhatsAppConfig, WhatsAppDelivery
from apps.whatsapp.voice import voice_enabled, needs_voice
from apps.whatsapp.delivery import dispatch
from apps.whatsapp.recording import transcode_recording
from tests.test_release3_platform_and_ops import r3_env

pytestmark = pytest.mark.django_db


@pytest.fixture
def contact(r3_env):
    customer=Customer.objects.create(tenant=r3_env['t1'],phone_number='+919991118883')
    return Conversation.objects.create(tenant=r3_env['t1'],customer=customer,channel='WHATSAPP')


@pytest.mark.parametrize('default,override,expected',[(True,None,True),(False,None,False),(True,False,False),(False,True,True)])
def test_contact_overrides_workspace_default(contact,default,override,expected):
    WhatsAppConfig.objects.filter(tenant=contact.tenant).update(voice_mode_enabled=default)
    Customer.objects.filter(pk=contact.customer_id).update(ai_voice_enabled=override)
    assert voice_enabled(contact.tenant_id,contact.customer_id) is expected
    second=Conversation.objects.create(tenant=contact.tenant,customer=contact.customer,channel='WHATSAPP')
    assert voice_enabled(second.tenant_id,second.customer_id) is expected


def test_contact_toggle_is_scoped_validated_and_keeps_human_mode(contact,r3_env):
    contact.status='HUMAN_HANDOVER';contact.save()
    client=Client();client.force_login(r3_env['owner1'])
    for value,expected in [('on',True),('off',False),('default',None)]:
        response=client.post(f'/conversations/{contact.pk}/action/',{'action':'voice_mode','voice_mode':value})
        assert response.status_code==200
        contact.customer.refresh_from_db();contact.refresh_from_db()
        assert contact.customer.ai_voice_enabled is expected and contact.status=='HUMAN_HANDOVER'
    assert client.post(f'/conversations/{contact.pk}/action/',{'action':'voice_mode','voice_mode':'bad'}).status_code==400
    client.force_login(r3_env['owner2'])
    assert client.post(f'/conversations/{contact.pk}/action/',{'action':'voice_mode','voice_mode':'on'}).status_code in (403,404)
    contact.customer.refresh_from_db();assert contact.customer.ai_voice_enabled is None


def test_preferences_return_in_inbox_messages(contact,r3_env):
    Customer.objects.filter(pk=contact.customer_id).update(ai_voice_enabled=True)
    client=Client();client.force_login(r3_env['owner1'])
    response=client.get(f'/conversations/{contact.pk}/messages/')
    assert response.status_code==200
    assert response.json()['voice_mode_override']=='on' and response.json()['ai_voice_enabled'] is True


def test_contact_off_restores_text_even_when_workspace_voice_is_on(contact):
    WhatsAppConfig.objects.filter(tenant=contact.tenant).update(voice_mode_enabled=True)
    Customer.objects.filter(pk=contact.customer_id).update(ai_voice_enabled=False)
    record=WhatsAppDelivery.objects.create(tenant=contact.tenant,dedup_key='reply:contact-off',recipient_phone=contact.customer.phone_number,
        payload={'text':'Hello','conversation_id':contact.pk,'sender_type':'BOT','ai_voice_eligible':True})
    with patch('apps.whatsapp.voice.synthesize') as tts,patch('apps.whatsapp.delivery.WhatsAppClient.send_text_message',return_value=(True,'wamid.contact')) as text:
        assert dispatch(record.pk)
    text.assert_called_once();tts.assert_not_called()


def test_real_browser_recording_transcode_when_available():
    if not shutil.which('ffmpeg'):pytest.skip('Real codec checked in Docker')
    source=subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=1',
        '-c:a','libopus','-f','webm','pipe:1'],capture_output=True,check=True,timeout=10).stdout
    encoded=transcode_recording(source,'audio/webm')
    assert encoded.startswith(b'ID3') or (encoded[0]==255 and encoded[1]&224==224)


@pytest.mark.parametrize('data,mime',[(b'fake','text/html'),(b'','audio/webm')])
def test_invalid_recordings_rejected(data,mime):
    with pytest.raises(ValueError):transcode_recording(data,mime)


def test_human_recording_upload_sends_staff_audio_without_ai(contact,r3_env,django_capture_on_commit_callbacks):
    contact.status='HUMAN_HANDOVER';contact.save()
    Customer.objects.filter(pk=contact.customer_id).update(ai_voice_enabled=True)
    client=Client();client.force_login(r3_env['staff1'])
    with patch('apps.whatsapp.recording.transcode_recording',return_value=b'ID3-human') as convert, \
         patch('apps.whatsapp.voice.synthesize') as tts, \
         patch('apps.whatsapp.delivery.WhatsAppClient.upload_media',return_value=(True,'123')), \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_media_message',return_value=(True,'wamid.human')) as send, \
         django_capture_on_commit_callbacks(execute=True):
        response=client.post(f'/api/inbox/conversations/{contact.pk}/media/',{'voice_recording':'true',
            'file':SimpleUploadedFile('voice.webm',b'human recording',content_type='audio/webm;codecs=opus')})
    assert response.status_code==201
    message=Message.objects.get(pk=response.json()['message']['id'])
    assert message.sender_type=='HUMAN' and message.media_mime=='audio/mpeg'
    assert default_storage.open(message.media_key).read()==b'ID3-human'
    tts.assert_not_called();send.assert_called_once();convert.assert_called_once()


def test_microphone_upload_rejected_in_bot_mode_before_conversion(contact,r3_env):
    client=Client();client.force_login(r3_env['staff1'])
    with patch('apps.whatsapp.recording.transcode_recording') as convert:
        result=client.post(f'/api/inbox/conversations/{contact.pk}/media/',{'voice_recording':'true',
            'file':SimpleUploadedFile('voice.webm',b'human',content_type='audio/webm')})
    assert result.status_code==409;convert.assert_not_called()


def test_explicit_retry_repairs_rejected_recording_without_overwriting_original(contact,r3_env,django_capture_on_commit_callbacks):
    from django.core.files.base import ContentFile
    contact.status='HUMAN_HANDOVER';contact.assigned_staff=r3_env['owner1'];contact.save()
    Message.objects.create(conversation=contact,direction='INBOUND',sender_type='CUSTOMER',message_text='Hi')
    key=default_storage.save(f'inbox_media/{contact.tenant_id}/{contact.pk}/old-voice.ogg',ContentFile(b'original voice'))
    message=Message.objects.create(conversation=contact,direction='OUTBOUND',sender_type='HUMAN',
        message_text='[AUDIO: voice-recording.ogg]',media_type='audio',media_key=key,media_mime='audio/ogg')
    delivery=WhatsAppDelivery.objects.create(tenant=contact.tenant,dedup_key=f'staff:{message.pk}',
        recipient_phone=contact.customer.phone_number,status='BLOCKED',attempts=1,last_error='131053 Media upload error',
        payload={'sender_type':'HUMAN','conversation_id':contact.pk,'message_id':message.pk,
            'media':{'media_type':'audio','storage_key':key,'mime_type':'audio/ogg','filename':'voice-recording.ogg','meta_media_id':'old-id'}})
    client=Client();client.force_login(r3_env['owner1'])
    with patch('apps.whatsapp.recording.transcode_recording',return_value=b'ID3-compatible') as convert, \
         patch('apps.tenants.spa_api.dispatch',return_value=False) as send, \
         django_capture_on_commit_callbacks(execute=True):
        response=client.post(f'/api/inbox/delivery/{delivery.pk}/retry/')
    assert response.status_code==200
    delivery.refresh_from_db();message.refresh_from_db()
    assert delivery.payload['media']['mime_type']=='audio/mpeg'
    assert 'meta_media_id' not in delivery.payload['media']
    assert delivery.attempts==1 and message.media_key==key
    assert default_storage.open(key).read()==b'original voice'
    assert delivery.payload['recording_original_media']['storage_key']==key
    convert.assert_called_once_with(b'original voice','audio/ogg');send.assert_called_once()


def test_bot_mode_does_not_repair_or_resend_a_failed_staff_recording(contact,r3_env):
    delivery=WhatsAppDelivery.objects.create(tenant=contact.tenant,dedup_key='staff:missing',recipient_phone=contact.customer.phone_number,
        status='BLOCKED',last_error='131053',payload={'sender_type':'HUMAN','conversation_id':contact.pk})
    client=Client();client.force_login(r3_env['owner1'])
    with patch('apps.whatsapp.recording.repair_rejected_recording') as repair:
        result=client.post(f'/api/inbox/delivery/{delivery.pk}/retry/')
    assert result.status_code==409;repair.assert_not_called()
