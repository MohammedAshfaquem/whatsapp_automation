"""Prepare audio outside delivery locks; never substitute text in Voice Mode."""
import logging
import re
from datetime import timedelta
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db.models import F, Q
from django.utils import timezone
from apps.chatbot.models import Message, Customer, Conversation
from .models import WhatsAppConfig, WhatsAppDelivery
from .delivery_context import resolve_conversation
from .speech import synthesize

logger = logging.getLogger(__name__)


def voice_enabled(tenant_id, customer_id=None):
    if tenant_id and customer_id:
        contact = Customer.objects.filter(pk=customer_id,tenant_id=tenant_id).values('ai_voice_enabled').first()
        if contact and contact['ai_voice_enabled'] is not None:
            return contact['ai_voice_enabled']
    return bool(tenant_id and WhatsAppConfig.objects.filter(tenant_id=tenant_id,voice_mode_enabled=True).exists())


def needs_voice(record):
    payload = record.payload or {}
    if not payload.get('ai_voice_eligible') or payload.get('sender_type')!='BOT' or payload.get('template'):
        return False
    customer_id = Conversation.objects.filter(pk=payload.get('conversation_id'),tenant_id=record.tenant_id,
        customer__phone_number=record.recipient_phone).values_list('customer_id',flat=True).first()
    return voice_enabled(record.tenant_id,customer_id)


def voice_asset(record):
    asset = (record.payload or {}).get('ai_voice_media') or {}
    message_id = (record.payload or {}).get('outbound_message_id')
    conversation_id = (record.payload or {}).get('conversation_id')
    prefix = f'inbox_media/{record.tenant_id}/{conversation_id}/{message_id}/'
    return asset if (asset.get('storage_key','').startswith(prefix)
        and asset.get('media_type')=='audio' and asset.get('mime_type')=='audio/ogg'
        and default_storage.exists(asset['storage_key'])) else None


def prepare_voice(delivery_id):
    record = WhatsAppDelivery.objects.get(pk=delivery_id)
    if record.status not in ('PENDING','FAILED') or not needs_voice(record):
        return True
    from apps.tenants.platform_auth import check_outbound_whatsapp_pause
    paused, _ = check_outbound_whatsapp_pause(record.tenant)
    if paused or (record.tenant and (not record.tenant.is_active or not record.tenant.is_subscription_active)):
        return True  # Keep the existing dispatcher responsible for the block.
    if voice_asset(record):
        return True
    conversation = resolve_conversation(record)
    if not conversation or (conversation.status!='BOT_ACTIVE' and not (
            record.payload.get('is_handover_reply') and conversation.status=='HUMAN_HANDOVER')):
        return True  # The existing dispatch gate records the suppression.
    if record.voice_attempts >= 3:
        if not record.voice_started_at or record.voice_started_at < timezone.now()-timedelta(minutes=3):
            WhatsAppDelivery.objects.filter(pk=record.pk,status__in=['PENDING','FAILED']).update(
                status='BLOCKED',last_error='AI voice preparation exhausted retries; review before resending.')
        return False
    message = Message.objects.filter(pk=record.payload.get('outbound_message_id'),
        conversation=conversation,conversation__tenant_id=record.tenant_id,
        direction='OUTBOUND',sender_type='BOT').first()
    if not message:
        WhatsAppDelivery.objects.filter(pk=record.pk,status__in=['PENDING','FAILED']).update(
            status='BLOCKED',last_error='AI voice reply origin could not be verified')
        return False
    claim = timezone.now()
    claimed = WhatsAppDelivery.objects.filter(pk=record.pk,status__in=['PENDING','FAILED'],
        voice_attempts=record.voice_attempts).filter(Q(voice_started_at__isnull=True) |
            Q(voice_started_at__lt=claim-timedelta(minutes=3))).update(
                voice_started_at=claim,voice_attempts=F('voice_attempts')+1)
    if not claimed:
        return False
    try:
        data = synthesize(record.payload)
        key = default_storage.save(f'inbox_media/{record.tenant_id}/{conversation.pk}/{message.pk}/ai-reply.ogg',ContentFile(data))
        asset = {'storage_key':key,'media_type':'audio','mime_type':'audio/ogg',
                 'filename':'ai-reply.ogg','size':len(data)}
        record.refresh_from_db()
        saved = WhatsAppDelivery.objects.filter(pk=record.pk,voice_started_at=claim,
            status__in=['PENDING','FAILED']).update(payload={**record.payload,'ai_voice_media':asset},
                voice_started_at=None,last_error='')
        return bool(saved)
    except Exception as error:
        logger.warning('AI speech preparation failed for delivery %s: %s',record.pk,type(error).__name__)
        WhatsAppDelivery.objects.filter(pk=record.pk,voice_started_at=claim,status__in=['PENDING','FAILED']).update(
            status='BLOCKED' if record.voice_attempts+1>=3 else 'FAILED',voice_started_at=None,
            last_error='AI voice generation unavailable. No text was sent. Retry audio or disable Voice Mode for future replies.')
        return False


def resolve_spoken_choice(transcript, conversation):
    """Resolve only an exact, unique choice from the previous bot reply."""
    if not voice_enabled(conversation.tenant_id,conversation.customer_id):
        return transcript
    previous = conversation.messages.filter(direction='OUTBOUND',sender_type='BOT').order_by('-pk').first()
    options = (previous.response_data or {}).get('options') if previous else None
    if not isinstance(options,list):
        return transcript
    def normalized(value):
        return re.sub(r'[^\w\s]','',value).casefold().strip()
    spoken = normalized(transcript)
    spoken = re.sub(r'^(?:i choose|choose|i would like|i want)\s+','',spoken)
    matches = [option.get('id') for option in options if normalized(str(option.get('title') or ''))==spoken]
    return str(matches[0]) if len(matches)==1 and matches[0] else transcript
