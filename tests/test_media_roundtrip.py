from unittest.mock import patch

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client
from django.utils import timezone

from apps.chatbot.models import Customer, Conversation, Message
from apps.whatsapp.models import WhatsAppDelivery
from tests.test_release3_platform_and_ops import r3_env

pytestmark = pytest.mark.django_db


@pytest.mark.parametrize('kind,mime,name', [('image','image/png','photo.png'),
    ('audio','audio/ogg','voice.ogg'), ('video','video/mp4','clip.mp4'),
    ('document','application/pdf','file.pdf')])
def test_staff_media_upload_dispatch_and_private_download(r3_env, django_capture_on_commit_callbacks, kind, mime, name):
    tenant = r3_env['t1']
    customer = Customer.objects.create(tenant=tenant, phone_number='+919999888888', last_whatsapp_event_at=timezone.now())
    conversation = Conversation.objects.create(tenant=tenant, customer=customer, channel='WHATSAPP', status='HUMAN_HANDOVER')
    client = Client()
    client.force_login(r3_env['staff1'])
    with patch('apps.whatsapp.delivery.WhatsAppClient.upload_media', return_value=(True,'123456')) as upload, \
         patch('apps.whatsapp.delivery.WhatsAppClient.send_media_message', return_value=(True,'wamid.roundtrip')) as send, \
         django_capture_on_commit_callbacks(execute=True):
        response = client.post(f'/api/inbox/conversations/{conversation.pk}/media/',
            {'file': SimpleUploadedFile(name,b'test media',content_type=mime)})
    assert response.status_code == 201
    message = Message.objects.get(pk=response.json()['message']['id'])
    assert message.media_type == kind
    assert WhatsAppDelivery.objects.get(pk=response.json()['delivery_id']).status == 'SENT'
    assert upload.call_args.kwargs['tenant'].pk == tenant.pk
    assert send.call_args.args[1] == kind
    download = client.get(response.json()['message']['media_url'])
    assert download.status_code == 200
    assert b''.join(download.streaming_content) == b'test media'
    other = Client()
    other.force_login(r3_env['owner2'])
    assert other.get(response.json()['message']['media_url']).status_code == 404
