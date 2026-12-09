from contextlib import contextmanager
from unittest.mock import Mock, patch

import pytest
from django.core.files.storage import default_storage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command
from django.utils import timezone

from apps.chatbot.models import Customer, Conversation, Message
from apps.tenants.models import Tenant
from apps.whatsapp.media import download_inbound_media, retry_inbound_media
from apps.whatsapp.models import WhatsAppWebhookLog
from apps.whatsapp.events import process_events

pytestmark = pytest.mark.django_db


@pytest.fixture
def attachment():
    tenant = Tenant.objects.create(name='Media test', slug='media-test')
    customer = Customer.objects.create(tenant=tenant, phone_number='+919999888777')
    conversation = Conversation.objects.create(tenant=tenant, customer=customer, status='HUMAN_HANDOVER', channel='WHATSAPP')
    return Message.objects.create(conversation=conversation, direction='INBOUND',
        message_text='[attachment:audio]', media_type='audio', media_provider_id='12345',
        external_message_id='wamid.media-test', media_name='audio_attachment')


def provider(mime, data=b'file bytes', url='https://lookaside.fbsbx.com/whatsapp_business/attachments/test', size=None):
    client = Mock()
    client.get.return_value.json.return_value = {'mime_type': mime, 'url': url, 'file_size': len(data) if size is None else size}
    response = Mock()
    response.iter_bytes.return_value = [data]
    @contextmanager
    def stream(*args, **kwargs):
        yield response
    client.stream.side_effect = stream
    context = Mock()
    context.__enter__ = Mock(return_value=client)
    context.__exit__ = Mock(return_value=False)
    return context, client


@pytest.mark.parametrize('kind,mime,extension', [('audio', 'audio/ogg; codecs=opus', '.ogg'),
    ('image', 'image/png', '.png'), ('video', 'video/mp4', '.mp4'),
    ('document', 'application/pdf', '.pdf')])
def test_private_download_persists_and_is_idempotent(attachment, kind, mime, extension):
    attachment.media_type = kind
    attachment.media_name = f'{kind}_attachment'
    attachment.save()
    context, client = provider(mime)
    with patch('apps.whatsapp.media.httpx.Client', return_value=context), \
         patch('apps.whatsapp.models.WhatsAppConfig.get_settings', return_value={'access_token': 'secret'}):
        assert download_inbound_media(attachment)
        attachment.refresh_from_db()
        assert not download_inbound_media(attachment)
    assert client.get.call_count == 1
    assert attachment.media_key.startswith(f'inbox_media/{attachment.conversation.tenant_id}/{attachment.conversation_id}/')
    assert attachment.media_name.endswith(extension)
    assert default_storage.open(attachment.media_key).read() == b'file bytes'
    assert Message.objects.count() == 1


@pytest.mark.parametrize('url', ['http://lookaside.fbsbx.com/file', 'https://example.com/file',
    'https://lookaside.fbsbx.com.evil.test/file', 'https://user:pass@lookaside.fbsbx.com/file'])
def test_media_url_cannot_leak_token(attachment, url):
    context, client = provider('audio/ogg', url=url)
    with patch('apps.whatsapp.media.httpx.Client', return_value=context), \
         patch('apps.whatsapp.models.WhatsAppConfig.get_settings', return_value={'access_token': 'secret'}):
        assert not download_inbound_media(attachment)
    client.stream.assert_not_called()
    attachment.refresh_from_db()
    assert not attachment.media_key
    assert 'secret' not in attachment.media_download_error


def test_failed_download_retries_without_replaying_messages(attachment):
    context, client = provider('audio/ogg')
    client.get.side_effect = RuntimeError('secret signed URL')
    with patch('apps.whatsapp.media.httpx.Client', return_value=context), \
         patch('apps.whatsapp.models.WhatsAppConfig.get_settings', return_value={'access_token': 'secret'}):
        for _ in range(4):
            retry_inbound_media()
    attachment.refresh_from_db()
    assert attachment.media_download_attempts == 3
    assert 'secret' not in attachment.media_download_error
    assert Message.objects.count() == 1


def test_download_rejects_oversized_and_truncated_file(attachment):
    context, client = provider('audio/ogg', size=17 * 1024**2)
    with patch('apps.whatsapp.media.httpx.Client', return_value=context), \
         patch('apps.whatsapp.models.WhatsAppConfig.get_settings', return_value={'access_token': 'secret'}):
        assert not download_inbound_media(attachment)
    client.stream.assert_not_called()


def test_incomplete_download_does_not_publish_file(attachment):
    context, client = provider('audio/ogg', data=b'truncated', size=100)
    with patch('apps.whatsapp.media.httpx.Client', return_value=context), \
         patch('apps.whatsapp.models.WhatsAppConfig.get_settings', return_value={'access_token': 'secret'}):
        assert not download_inbound_media(attachment)
    attachment.refresh_from_db()
    assert not attachment.media_key


def test_download_claim_prevents_concurrent_worker(attachment):
    Message.objects.filter(pk=attachment.pk).update(media_download_started_at=timezone.now())
    with patch('apps.whatsapp.media.httpx.Client') as client:
        assert not download_inbound_media(attachment)
    client.assert_not_called()


def test_office_document_upload_handles_generic_browser_mime(attachment):
    from apps.tenants.inbox_enhancements import save_inbox_media
    saved = save_inbox_media(SimpleUploadedFile('requirements.docx', b'document', content_type='application/octet-stream'),
        attachment.conversation.tenant_id, attachment.conversation_id)
    assert saved['media_type'] == 'document'
    assert saved['media_mime'] == 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'


def test_recover_uses_webhook_without_replaying_chat(attachment):
    attachment.media_provider_id = ''
    attachment.save()
    WhatsAppWebhookLog.objects.create(tenant=attachment.conversation.tenant,
        whatsapp_message_id=attachment.external_message_id,
        raw_payload={'type': 'audio', 'audio': {'id': '99999', 'mime_type': 'audio/ogg'}})
    with patch('apps.whatsapp.management.commands.recover_inbox_media.retry_inbound_media', return_value=0):
        call_command('recover_inbox_media')
    attachment.refresh_from_db()
    assert attachment.media_provider_id == '99999'
    assert Message.objects.count() == 1


def test_webhook_preserves_media_id_in_human_handover(attachment):
    payload = {'entry': [{'changes': [{'value': {'messages': [{
        'id': 'wamid.new-voice', 'from': '919999888777', 'type': 'audio',
        'audio': {'id': '56789', 'mime_type': 'audio/ogg; codecs=opus', 'voice': True},
    }]}}]}]}
    process_events(payload, tenant=attachment.conversation.tenant)
    message = Message.objects.get(external_message_id='wamid.new-voice')
    assert message.media_provider_id == '56789'
    assert message.media_type == 'audio'
    assert Message.objects.filter(direction='OUTBOUND').count() == 0
