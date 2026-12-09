"""Understand new voice turns without replacing the original message or attachment."""
import logging
import time

from django.core.files.storage import default_storage

from .gemini_service import GeminiChatService

logger = logging.getLogger(__name__)
MAX_AUDIO_BYTES = 10 * 1024 * 1024
SUPPORTED_MIMES = {'audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/aac',
                   'audio/wav', 'audio/x-wav', 'audio/flac'}


def understand_voice(message):
    if message.audio_transcript:
        return message.audio_transcript
    if message.media_type != 'audio' or not GeminiChatService.is_configured():
        return None
    try:
        if not message.media_key:
            from apps.whatsapp.media import download_inbound_media
            download_inbound_media(message)
            message.refresh_from_db()
            # The independent media worker may already own this download.
            for _ in range(10):
                if message.media_key or not message.media_download_started_at:
                    break
                time.sleep(0.2)
                message.refresh_from_db()
        mime = message.media_mime.split(';', 1)[0].strip().lower()
        expected_prefix = f'inbox_media/{message.conversation.tenant_id}/{message.conversation_id}/{message.pk}/'
        if (not message.media_key.startswith(expected_prefix) or mime not in SUPPORTED_MIMES
                or message.media_size > MAX_AUDIO_BYTES):
            return None
        with default_storage.open(message.media_key, 'rb') as stream:
            data = stream.read(MAX_AUDIO_BYTES + 1)
        if not data or len(data) > MAX_AUDIO_BYTES:
            return None
        transcript = GeminiChatService.transcribe_audio(data, mime)
        if transcript:
            type(message).objects.filter(pk=message.pk).update(audio_transcript=transcript)
            message.audio_transcript = transcript
            from .inbox_events import emit_inbox_event
            emit_inbox_event(message.conversation.tenant_id,'transcript')
        return transcript
    except Exception as error:
        logger.warning('Voice understanding unavailable: %s', type(error).__name__)
        return None
