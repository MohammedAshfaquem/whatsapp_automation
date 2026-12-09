"""Inbound events preserve real user content and replay stored responses on retries."""
import logging
import json
import re
from datetime import datetime, timezone as utc_timezone
from django.utils import timezone
from django.db import DatabaseError
from apps.chatbot.conversation_service import ConversationService
from apps.chatbot.models import ChannelChoice
from .models import WhatsAppDelivery, WhatsAppWebhookLog
from .delivery import dispatch

logger = logging.getLogger(__name__)


def _extract_ad_referral(message):
    """Extract bounded Click-to-WhatsApp Meta Ad referral fields when present."""
    raw = message.get('referral')
    if not isinstance(raw, dict):
        return None
    ad = {
        'source_type': str(raw.get('source_type') or '')[:40].strip(),
        'source_id': str(raw.get('source_id') or '')[:80].strip(),
        'source_url': str(raw.get('source_url') or '')[:300].strip(),
        'headline': str(raw.get('headline') or '')[:200].strip(),
        'body': str(raw.get('body') or '')[:500].strip(),
        'media_type': str(raw.get('media_type') or '')[:40].strip(),
        'ctwa_clid': str(raw.get('ctwa_clid') or '')[:200].strip(),
    }
    cleaned = {k: v for k, v in ad.items() if v}
    return cleaned or None


def process_events(payload, tenant=None):
    processed = 0
    failures = 0
    for entry in payload.get('entry', []):
        for change in entry.get('changes', []):
            value = change.get('value', {})
            for event in value.get('statuses', []):
                if not event.get('id'):
                    continue
                state = event.get('status', '').upper()
                delivery_qs = WhatsAppDelivery.objects.filter(provider_message_id=event.get('id', ''))
                if tenant:
                    delivery_qs = delivery_qs.filter(tenant=tenant)
                delivery = delivery_qs.first()
                if delivery and state in ('SENT', 'DELIVERED', 'READ', 'FAILED'):
                    ranks = {'PENDING': 0, 'SENDING': 0, 'UNKNOWN': 0, 'FAILED': 0, 'SENT': 1, 'DELIVERED': 2, 'READ': 3}
                    if ranks[state] >= ranks.get(delivery.status, 0) or (state == 'FAILED' and delivery.status not in ('DELIVERED', 'READ')):
                        # A failure webhook is final until staff have inspected the error.
                        delivery.status = 'BLOCKED' if state == 'FAILED' else state
                        delivery.last_error = str(event.get('errors', '')) if state == 'FAILED' else ''
                        delivery.save()
            names = {contact.get('wa_id'): contact.get('profile', {}).get('name') for contact in value.get('contacts', [])}
            for message in value.get('messages', []):
                message_id = message.get('id', '')
                sender = str(message.get('from', ''))
                if not message_id or not re.fullmatch(r'\+?\d{7,20}', sender):
                    continue
                phone = '+' + sender.lstrip('+')
                log, _ = WhatsAppWebhookLog.objects.get_or_create(
                    tenant=tenant,
                    event_type='message',
                    whatsapp_message_id=message_id,
                    defaults={'sender_phone': phone, 'raw_payload': message}
                )
                if log.is_processed:
                    continue
                try:
                    flow_response = None
                    kind = message.get('type')
                    if kind=='reaction':
                        from apps.tenants.inbox_features import find_provider_message
                        from apps.chatbot.models import MessageReaction
                        details=message.get('reaction') or {}
                        target=find_provider_message(tenant.pk if tenant else None,details.get('message_id',''),phone)
                        emoji=str(details.get('emoji') or '')[:32]
                        if target:MessageReaction.objects.update_or_create(message=target,actor=f'wa:{phone}',defaults={'emoji':emoji})
                        log.is_processed=True;log.save(update_fields=['is_processed']);processed+=1
                        continue
                    if kind == 'text':
                        text = message.get('text', {}).get('body', '').strip()
                    elif kind == 'image':
                        caption = message.get('image', {}).get('caption', '').strip()
                        text = '[attachment:image]' + (f'\n{caption}' if caption else '')
                    elif kind == 'interactive':
                        interactive = message.get('interactive', {})
                        selected = interactive.get(interactive.get('type', ''), {})
                        if interactive.get('type') == 'nfm_reply':
                            raw = selected.get('response_json', '')
                            try:
                                flow_response = json.loads(raw) if isinstance(raw, str) and len(raw) <= 8000 else {}
                            except (ValueError, TypeError):
                                flow_response = {}
                            if not isinstance(flow_response, dict):
                                flow_response = {}
                            text = 'Booking form submitted'
                        else:
                            text = selected.get('id') or selected.get('title', '')
                    elif kind == 'button':
                        text = message.get('button', {}).get('payload') or message.get('button', {}).get('text', '')
                    elif kind == 'location':
                        location = message.get('location', {})
                        lat, lng = float(location['latitude']), float(location['longitude'])
                        if not (-90 <= lat <= 90 and -180 <= lng <= 180):
                            raise ValueError('Invalid shared location')
                        text = f"Shared location: {location.get('name', '')} {location.get('address', '')} https://maps.google.com/?q={lat},{lng}"
                    else:
                        caption = str((message.get(kind) or {}).get('caption') or '').strip()
                        text = f'[attachment:{kind}]' + (f'\n{caption}' if caption else '')
                    if not text:
                        text = '[attachment:unsupported]'
                    if tenant and kind == 'text' and text.strip().upper() in ('STOP', 'UNSUBSCRIBE', 'STOP ALL'):
                        from django.db import transaction
                        from apps.chatbot.models import Customer
                        from apps.crm.models import ContactConsent
                        # Same customer lock as campaign dispatch: once this commits,
                        # any not-yet-transmitted broadcast is suppressed.
                        with transaction.atomic():
                            contact = Customer.objects.select_for_update().filter(tenant=tenant, phone_number=phone).first()
                            if contact:
                                ContactConsent.objects.update_or_create(tenant=tenant, contact=contact,
                                    defaults={'is_opted_out': True, 'opted_out_at': timezone.now()})
                    source_time = None
                    try:
                        if message.get('timestamp'):
                            source_time = datetime.fromtimestamp(int(message['timestamp']), tz=utc_timezone.utc)
                    except (ValueError, TypeError, OverflowError, OSError):
                        logger.warning('Invalid source timestamp on inbound event %s', message_id)
                    image_options = {'image_media_id': message.get('image', {}).get('id')} if kind == 'image' else {}
                    if kind in ('image', 'document', 'audio', 'video','sticker'):
                        media_block = message.get(kind, {}) or {}
                        image_options['external_media'] = {
                            'media_type': kind,
                            'media_name': media_block.get('filename') or f'{kind}_attachment',
                            'media_mime': media_block.get('mime_type', ''),
                            'media_provider_id': media_block.get('id', ''),
                        }
                    if flow_response is not None:
                        image_options['flow_response'] = flow_response
                    if (message.get('context') or {}).get('id'):
                        image_options['external_reply_to']=(message.get('context') or {})['id']
                    ad_referral = _extract_ad_referral(message)
                    if ad_referral is not None:
                        image_options['ad_referral'] = ad_referral
                    result = ConversationService.process_message(phone_number=phone, message_text=text,
                        channel=ChannelChoice.WHATSAPP, external_message_id=message_id,
                        customer_name=names.get(sender.lstrip('+')), external_timestamp=source_time,
                        tenant=tenant, **image_options)
                    if result.get('ignored_reason'):
                        logger.info('Ignored out-of-order inbound event %s', message_id)
                    ok = True
                    if result.get('reply'):
                        from apps.chatbot.models import Conversation, ConversationStatus
                        conv_id = result.get('conversation_id')
                        conv_is_bot = True
                        if conv_id:
                            conv_is_bot = Conversation.objects.filter(id=conv_id, status=ConversationStatus.BOT_ACTIVE).exists()
                        is_handover_reply = bool(result.get('handover_required'))
                        if conv_is_bot or is_handover_reply:
                            dedup = f'reply:{tenant.id}:{message_id}' if tenant else f'reply:{message_id}'
                            record, _ = WhatsAppDelivery.objects.get_or_create(
                                tenant=tenant,
                                dedup_key=dedup,
                                defaults={
                                    'recipient_phone': phone,
                                    'payload': {
                                        'text': result['reply'],
                                        'conversation_id': conv_id,
                                        'sender_type': 'BOT',
                                        'ai_voice_eligible': True,
                                        'outbound_message_id': result.get('outbound_message_id'),
                                        'is_handover_reply': is_handover_reply,
                                        'options': result.get('options'),
                                        'flow': result.get('flow')
                                    }
                                }
                            )
                            ok = dispatch(record.pk)
                        else:
                            logger.info('Suppressed bot automated reply for conversation %s because status is not BOT_ACTIVE', conv_id)
                            ok = True
                    log.is_processed = ok
                    log.error_message = '' if ok else 'Reply delivery failed or is uncertain. Review the outbound queue.'
                    log.save()
                    processed += int(ok)
                except Exception as error:
                    logger.exception('Unable to process inbound event %s', message_id)
                    log.error_message = str(error)
                    try:
                        log.save(update_fields=['error_message'])
                    except DatabaseError:
                        logger.warning('Could not persist failure log for inbound event %s', message_id)
                    failures += 1
    return {'status': 'EVENT_PROCESSED', 'processed': processed, 'failures': failures}
