"""Explicit staff-device push test using an existing agreed conversation; sends NO WhatsApp message."""
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.contrib.sessions.models import Session
from django.utils import timezone
from mobile_push.models import Device, Delivery
from mobile_push.worker import permitted
from mobile_push.firebase import configured
from apps.chatbot.models import Message, ChatPreference

class Command(BaseCommand):
    help = 'Queue one generic native alert for an explicitly selected device and agreed conversation.'

    def add_arguments(self, parser):
        parser.add_argument('--device-id', required=True)
        parser.add_argument('--user-id', type=int, required=True)
        parser.add_argument('--conversation-id', type=int, required=True)
        parser.add_argument('--confirm', action='store_true')

    def handle(self, *args, **options):
        if not options['confirm'] or not configured():
            raise CommandError('Explicit --confirm and configured native FCM are required.')
        with transaction.atomic():
            device = Device.objects.select_for_update().select_related('user', 'tenant').filter(
                device_id=options['device_id'], user_id=options['user_id']).first()
            if not device or not permitted(device.user, device.tenant):
                raise CommandError('Owned device and current staff workspace access are required.')
            if not Session.objects.filter(session_key=device.session_key, expire_date__gt=timezone.now()).exists():
                raise CommandError('Sign in and enable notifications on this device again.')
            message = Message.objects.filter(conversation_id=options['conversation_id'],
                conversation__tenant_id=device.tenant_id, direction='INBOUND', conversation__channel='WHATSAPP').order_by('-pk').first()
            if not message:
                raise CommandError('Choose an authorized test conversation with an existing inbound WhatsApp message.')
            if ChatPreference.objects.filter(user=device.user, conversation_id=message.conversation_id, muted=True).exists():
                raise CommandError('The chosen test conversation is muted; no alert queued.')
            job, created = Delivery.objects.get_or_create(device=device, message=message)
            if not created:
                raise CommandError('This alert already exists. Use a fresh agreed test inbound message; no duplicate queued.')
        self.stdout.write(f'Queued generic native alert #{job.pk}. No WhatsApp message or conversation setting was changed. Verify phone display and navigation separately.')
