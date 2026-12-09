"""Private inbound media retrieval, independent of message and bot processing."""
import logging
import re
import tempfile
from datetime import timedelta
from pathlib import PurePosixPath
from urllib.parse import urlsplit

import httpx
from django.core.files import File
from django.core.files.storage import default_storage
from django.db.models import F, Q
from django.utils import timezone

logger = logging.getLogger(__name__)
MIME_TYPES = {
    'image/jpeg': ('image', '.jpg'), 'image/png': ('image', '.png'),
    'image/webp': ('image', '.webp'),
    'audio/aac': ('audio', '.aac'), 'audio/amr': ('audio', '.amr'),
    'audio/mpeg': ('audio', '.mp3'), 'audio/mp4': ('audio', '.m4a'),
    'audio/ogg': ('audio', '.ogg'),
    'video/mp4': ('video', '.mp4'), 'video/3gpp': ('video', '.3gp'),
    'application/pdf': ('document', '.pdf'), 'text/plain': ('document', '.txt'),
    'application/msword': ('document', '.doc'),
    'application/vnd.ms-excel': ('document', '.xls'),
    'application/vnd.ms-powerpoint': ('document', '.ppt'),
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ('document', '.docx'),
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ('document', '.xlsx'),
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': ('document', '.pptx'),
}
LIMITS = {'image': 5 * 1024**2, 'audio': 16 * 1024**2,
          'video': 16 * 1024**2, 'document': 100 * 1024**2,'sticker':500*1024}


def normalized_mime(value):
    return str(value or '').split(';', 1)[0].strip().lower()


def download_inbound_media(message):
    """Publish a storage key only after a complete bounded authenticated download."""
    from apps.chatbot.models import Message
    from .models import WhatsAppConfig
    from .whatsapp_client import WhatsAppClient

    if message.media_key or not message.media_provider_id or not message.conversation.tenant_id:
        return False
    # Compare-and-swap prevents two workers downloading the same attachment.
    claimed = Message.objects.filter(pk=message.pk, media_key='',
        media_download_attempts=message.media_download_attempts).filter(
            Q(media_download_started_at__isnull=True) | Q(media_download_started_at__lt=timezone.now() - timedelta(minutes=3))).update(
            media_download_attempts=F('media_download_attempts') + 1, media_download_started_at=timezone.now())
    if not claimed:
        return False
    saved_key = None
    try:
        if not re.fullmatch(r'\d{1,100}', message.media_provider_id):
            raise ValueError('Invalid provider media ID')
        tenant = message.conversation.tenant
        token = WhatsAppConfig.get_settings(tenant=tenant).get('access_token')
        if not token:
            raise ValueError('Media access token is unavailable')
        headers = {'Authorization': f'Bearer {token}'}
        with httpx.Client(timeout=httpx.Timeout(30, connect=10), follow_redirects=False) as client:
            result = client.get(f'{WhatsAppClient.GRAPH_API_BASE_URL}/{WhatsAppClient.GRAPH_API_VERSION}/{message.media_provider_id}', headers=headers)
            result.raise_for_status()
            metadata = result.json()
            mime = normalized_mime(metadata.get('mime_type'))
            media_type, extension = MIME_TYPES.get(mime, ('', ''))
            if mime=='image/webp' and message.media_type=='sticker':media_type='sticker'
            if not media_type or media_type != message.media_type:
                raise ValueError('Unsupported or mismatched attachment format')
            limit = LIMITS[media_type]
            if int(metadata.get('file_size') or 0) > limit:
                raise ValueError('Attachment exceeds the supported size limit')
            url = str(metadata.get('url') or '')
            parsed = urlsplit(url)
            if (parsed.scheme != 'https' or parsed.hostname != 'lookaside.fbsbx.com'
                    or parsed.port not in (None, 443) or parsed.username or parsed.password):
                raise ValueError('Untrusted media download URL')
            with tempfile.SpooledTemporaryFile(max_size=1024**2) as file:
                size = 0
                with client.stream('GET', url, headers=headers) as response:
                    response.raise_for_status()
                    for chunk in response.iter_bytes():
                        size += len(chunk)
                        if size > limit:
                            raise ValueError('Attachment exceeds the supported size limit')
                        file.write(chunk)
                if size == 0:
                    raise ValueError('Attachment is empty')
                if metadata.get('file_size') and size != int(metadata['file_size']):
                    raise ValueError('Attachment download was incomplete')
                file.seek(0)
                name = PurePosixPath(message.media_name.replace('\\', '/')).name
                if not name or name == f'{media_type}_attachment':
                    name = f'{media_type}_{message.pk}{extension}'
                name = re.sub(r'[^\w.\-]', '_', name)[:120]
                key = f'inbox_media/{tenant.pk}/{message.conversation_id}/{message.pk}/{name}'
                saved_key = default_storage.save(key, File(file, name=name))
            updated = Message.objects.filter(pk=message.pk, media_key='').update(
                media_key=saved_key, media_name=name, media_mime=mime, media_size=size,
                media_download_error='', media_download_started_at=None)
            if not updated:
                default_storage.delete(saved_key)
            if updated:
                from apps.chatbot.inbox_events import emit_inbox_event
                emit_inbox_event(message.conversation.tenant_id,'media')
            return bool(updated)
    except Exception as error:
        if saved_key:
            default_storage.delete(saved_key)
        # Never store provider responses, signed URLs or credentials in error text.
        reason = str(error) if isinstance(error, ValueError) else 'Attachment download failed; retry or request a resend.'
        Message.objects.filter(pk=message.pk, media_key='').update(media_download_error=reason[:200], media_download_started_at=None)
        logger.warning('Inbound attachment download failed for message %s (%s)', message.pk, type(error).__name__)
        return False


def retry_inbound_media(limit=5):
    from apps.chatbot.models import Message
    pending = Message.objects.filter(direction='INBOUND', media_key='', media_download_attempts__lt=3).exclude(
        media_provider_id='').filter(conversation__tenant__isnull=False).filter(
            Q(media_download_started_at__isnull=True) | Q(media_download_started_at__lt=timezone.now() - timedelta(minutes=3))
        ).select_related('conversation__tenant').order_by('pk')[:limit]
    return sum(download_inbound_media(message) for message in pending)
