"""Bounded private video understanding; never mutates bookings or replays messages."""
import logging
import time
from django.core.files.storage import default_storage
from ..gemini_service import GeminiChatService
from .media_reply import MEDIA_INSTRUCTION, prompt_for_media, safe_media_reply

logger = logging.getLogger(__name__)
MAX_VIDEO_BYTES = 16 * 1024 * 1024
UNAVAILABLE = 'I could not analyze this video right now. Please resend a short clip or describe what you need help with.'


def generate_reply(message, conversation):
    if not GeminiChatService.is_configured():
        return UNAVAILABLE
    try:
        if not message.media_key:
            from apps.whatsapp.media import download_inbound_media
            download_inbound_media(message)
            message.refresh_from_db()
            for _ in range(10):
                if message.media_key or not message.media_download_started_at:
                    break
                time.sleep(.2)
                message.refresh_from_db()
        prefix = f'inbox_media/{conversation.tenant_id}/{conversation.pk}/{message.pk}/'
        mime = message.media_mime.split(';')[0].strip().lower()
        if (not message.media_key.startswith(prefix) or mime not in ('video/mp4','video/3gpp')
                or message.media_size > MAX_VIDEO_BYTES):
            return UNAVAILABLE
        with default_storage.open(message.media_key,'rb') as stream:
            data = stream.read(MAX_VIDEO_BYTES+1)
        if not data or len(data) > MAX_VIDEO_BYTES:
            return UNAVAILABLE
        prompt = prompt_for_media('video',message.message_text,conversation.customer.preferred_language)
        reply = GeminiChatService.generate_reply(prompt,video_bytes=data,mime_type=mime,
            system_instruction=MEDIA_INSTRUCTION,customer_reply=True)
        return safe_media_reply(reply,'video',message.message_text) if reply else UNAVAILABLE
    except Exception as error:
        logger.warning('Video understanding unavailable: %s',type(error).__name__)
        return UNAVAILABLE
