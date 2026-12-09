"""Durable FCM queue. No provider calls in the inbound webhook."""
from datetime import timedelta
from time import monotonic
from django.conf import settings
from django.contrib.sessions.models import Session
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare
from apps.tenants.capabilities import can_perform_action
from apps.tenants.models import TenantMembership
from apps.chatbot.models import ChatPreference
from .models import Device, Delivery
from .firebase import configured, get_app
from .preview import notification_content


def permitted(user, tenant):
    return (user.is_active and user.is_staff and tenant.is_active and
        TenantMembership.objects.filter(user=user, tenant=tenant, is_active=True).exists() and
        can_perform_action(user, tenant, 'inbox', 'view')[0])


def queue_message(message):
    conversation = message.conversation
    if not configured() or message.direction != 'INBOUND' or conversation.channel != 'WHATSAPP':
        return
    for device in Device.objects.filter(tenant_id=conversation.tenant_id).select_related('user', 'tenant'):
        if permitted(device.user, device.tenant):
            Delivery.objects.get_or_create(device=device, message=message)


def send(device, job):
    from firebase_admin import messaging
    app = get_app()
    conversation = job.message.conversation
    title, body = notification_content(job.message)
    return messaging.send(messaging.Message(token=device.token,
        notification=messaging.Notification(title=title, body=body),
        data={'tenant_id': str(device.tenant_id), 'conversation_id': str(conversation.pk), 'event_id': f'message-{job.message_id}'},
        android=messaging.AndroidConfig(priority='high', ttl=timedelta(minutes=5),
            collapse_key=f'conversation-{conversation.pk}', notification=messaging.AndroidNotification(
                channel_id='staff_inbox', tag=f'conversation-{conversation.pk}', visibility='private', sound='default'))), app=app)


def process_mobile_push(limit=10, budget_seconds=15):
    if not configured():
        return
    from firebase_admin import exceptions, messaging
    now = timezone.now()
    deadline = monotonic() + budget_seconds
    Delivery.objects.filter(created_at__lt=now - timedelta(days=2)).delete()
    ids = list(Delivery.objects.filter(finished_at__isnull=True, attempts__lt=5,
        next_attempt_at__lte=now).order_by('pk').values_list('pk', flat=True)[:limit])
    for pk in ids:
        if monotonic() >= deadline:
            break
        # Lock serializes concurrent workers and token changes through provider acceptance.
        # A crash after provider acceptance can still redeliver: stable event/tag deduplicate client display.
        with transaction.atomic():
            ref = Delivery.objects.filter(pk=pk).values('device_id').first()
            if not ref:
                continue
            device = Device.objects.select_for_update(skip_locked=True, of=('self',)).select_related('user', 'tenant').filter(pk=ref['device_id']).first()
            job = Delivery.objects.select_for_update(skip_locked=True, of=('self',)).select_related('message__conversation').filter(
                pk=pk, finished_at__isnull=True, attempts__lt=5, next_attempt_at__lte=timezone.now()).first()
            if not device or not job:
                continue
            conversation = job.message.conversation
            session = Session.objects.filter(session_key=device.session_key, expire_date__gt=timezone.now()).first()
            session_user = session.get_decoded().get('_auth_user_id') if session else None
            session_hash = session.get_decoded().get('_auth_user_hash', '') if session else ''
            hash_valid = constant_time_compare(session_hash, device.user.get_session_auth_hash())
            allowed = (hash_valid and str(session_user) == str(device.user_id) and conversation.tenant_id == device.tenant_id and
                permitted(device.user, device.tenant) and not ChatPreference.objects.filter(
                    user=device.user, conversation=conversation, muted=True).exists())
            if not allowed or job.created_at < timezone.now() - timedelta(minutes=5):
                job.finished_at = timezone.now(); job.outcome = 'skipped'; job.save()
                continue
            job.attempts += 1
            job.next_attempt_at = timezone.now() + timedelta(seconds=min(120, 2 ** job.attempts * 5))
            try:
                send(device, job)
            except messaging.UnregisteredError:
                device.delete()
                continue
            except (exceptions.InvalidArgumentError, exceptions.PermissionDeniedError, exceptions.UnauthenticatedError, messaging.SenderIdMismatchError):
                # A bad payload or credential/project configuration must not delete a valid token.
                job.finished_at = timezone.now(); job.outcome = 'rejected'
            except Exception:
                job.outcome = 'retry' if job.attempts < 5 else 'exhausted'
                if job.attempts >= 5:
                    job.finished_at = timezone.now()
            else:
                job.finished_at = timezone.now(); job.outcome = 'accepted'
            job.save()
