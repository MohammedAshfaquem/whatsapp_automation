"""Recover attachment references from stored webhooks without replaying messages."""
from django.core.management.base import BaseCommand
from apps.chatbot.models import Message
from apps.whatsapp.models import WhatsAppWebhookLog
from apps.whatsapp.media import retry_inbound_media


class Command(BaseCommand):
    help = 'Recover missing media references from webhook logs and download attachments. Never replays chatbot replies.'

    def add_arguments(self, parser):
        parser.add_argument('--limit', type=int, default=100)

    def handle(self, *args, **options):
        limit = max(1, min(options['limit'], 1000))
        messages = Message.objects.filter(direction='INBOUND', media_key='', media_provider_id='').filter(
            media_type__in=['image', 'audio', 'video', 'document']).select_related('conversation').order_by('-pk')[:limit]
        recovered = 0
        for message in messages:
            log = WhatsAppWebhookLog.objects.filter(tenant_id=message.conversation.tenant_id,
                whatsapp_message_id=message.external_message_id).order_by('-pk').first()
            if not log or not isinstance(log.raw_payload, dict):
                continue
            block = log.raw_payload.get(message.media_type, {})
            media_id = str(block.get('id') or '') if isinstance(block, dict) else ''
            if media_id.isdecimal() and len(media_id) <= 100:
                recovered += Message.objects.filter(pk=message.pk, media_provider_id='').update(media_provider_id=media_id)
        downloaded = retry_inbound_media(limit=min(limit, 10))
        self.stdout.write(f'Recovered {recovered} attachment references; downloaded {downloaded}. Remaining downloads run in the retry worker.')
