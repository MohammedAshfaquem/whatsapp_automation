"""Private, durable Web Push alerts for authenticated workspace members."""
import base64
import hashlib
import json
import logging
from datetime import timedelta
from urllib.parse import urlsplit

from django.conf import settings
from django.db import transaction
from django.http import JsonResponse, HttpResponse, FileResponse
from django.utils import timezone
from django.views.decorators.http import require_GET, require_http_methods

from .models import PushSubscription, PushDelivery
from .spa_api import api_login_required, _parse_body
from .capabilities import can_perform_action

logger = logging.getLogger(__name__)
# Accept only known browser push services: never send requests to arbitrary URLs.
PUSH_HOSTS = {'fcm.googleapis.com', 'updates.push.services.mozilla.com',
              'web.push.apple.com', 'wns2-par02p.notify.windows.com'}


def configured():
    return bool(settings.WEB_PUSH_PUBLIC_KEY and settings.WEB_PUSH_PRIVATE_KEY and settings.WEB_PUSH_SUBJECT)


def service_worker(request):
    response = FileResponse(open(settings.BASE_DIR / 'static/pwa/sw.js', 'rb'), content_type='application/javascript')
    response['Cache-Control'] = 'no-cache'
    response['Service-Worker-Allowed'] = '/app/'
    return response


def manifest(request):
    return JsonResponse({
        'id': '/app/', 'name': 'WhatsApp Automation', 'short_name': 'WA Automation',
        'start_url': '/app/', 'scope': '/app/', 'display': 'standalone',
        'background_color': '#ffffff', 'theme_color': '#0d231b',
        'icons': [{'src': f'/static/pwa/icon-{size}.png', 'sizes': f'{size}x{size}',
                   'type': 'image/png', 'purpose': 'any'} for size in (192, 512)],
    }, content_type='application/manifest+json')


@api_login_required
@require_GET
def config_api(request):
    tenant = getattr(request, 'tenant', None)
    if not tenant or not can_perform_action(request.user, tenant, 'inbox', 'view')[0]:
        return JsonResponse({'error': 'Permission denied'}, status=403)
    return JsonResponse({'enabled': configured(), 'public_key': settings.WEB_PUSH_PUBLIC_KEY})


def validate_subscription(data):
    if not isinstance(data, dict):
        raise ValueError('Invalid push subscription.')
    endpoint = data.get('endpoint', '')
    if not isinstance(endpoint, str) or len(endpoint) > 2048:
        raise ValueError('Invalid push endpoint.')
    parsed = urlsplit(endpoint)
    if (parsed.scheme != 'https' or parsed.hostname not in PUSH_HOSTS or
            parsed.port not in (None, 443) or parsed.username or parsed.password or parsed.fragment):
        raise ValueError('Unsupported push service. Use Chrome, Firefox or Safari.')
    keys = data.get('keys', {})
    if not isinstance(keys, dict):
        raise ValueError('Invalid push keys.')
    for key, size in [('p256dh', 65), ('auth', 16)]:
        value = keys.get(key, '')
        if not isinstance(value, str) or len(value) > 128:
            raise ValueError('Invalid push keys.')
        try:
            decoded = base64.b64decode(value + '=' * (-len(value) % 4), altchars=b'-_', validate=True)
            if len(decoded) != size or (key == 'p256dh' and decoded[0] != 4):
                raise ValueError()
        except Exception:
            raise ValueError('Invalid push keys.')
    return {'endpoint': endpoint, 'keys': {k: keys[k] for k in ('p256dh', 'auth')}}


@api_login_required
@require_http_methods(['POST', 'DELETE'])
def subscription_api(request):
    tenant = getattr(request, 'tenant', None)
    if not tenant or not can_perform_action(request.user, tenant, 'inbox', 'view')[0]:
        return JsonResponse({'error': 'Permission denied'}, status=403)
    data = _parse_body(request)
    try:
        subscription = validate_subscription(data)
    except (ValueError, TypeError):
        return JsonResponse({'error': 'Invalid or unsupported push subscription.'}, status=400)
    digest = hashlib.sha256(subscription['endpoint'].encode()).hexdigest()
    if request.method == 'DELETE':
        PushSubscription.objects.filter(endpoint_hash=digest, user=request.user, tenant=tenant).delete()
    else:
        if not configured():
            return JsonResponse({'error': 'Notifications are not configured on the server yet.'}, status=503)
        # A browser subscription belongs to one signed-in account/workspace at a time.
        PushSubscription.objects.update_or_create(endpoint_hash=digest, defaults={
            'user': request.user, 'tenant': tenant, 'subscription': subscription,
            'session_key': request.session.session_key})
    return JsonResponse({'ok': True})


def queue_message(message):
    """Called inside message creation's transaction; no network work in the webhook."""
    conversation = message.conversation
    if not configured() or message.direction != 'INBOUND' or conversation.channel != 'WHATSAPP' or not conversation.tenant_id:
        return
    subscriptions = PushSubscription.objects.filter(tenant_id=conversation.tenant_id, user__is_active=True)
    for subscription in subscriptions.select_related('user', 'tenant'):
        if not can_perform_action(subscription.user, subscription.tenant, 'inbox', 'view')[0]:
            continue
        PushDelivery.objects.get_or_create(subscription=subscription, message=message)


def process_push(limit=50):
    if not configured():
        return
    from pywebpush import webpush, WebPushException
    from apps.chatbot.models import ChatPreference
    from django.contrib.sessions.models import Session
    now = timezone.now()
    PushDelivery.objects.filter(created_at__lt=now-timedelta(days=2)).delete()
    ids = list(PushDelivery.objects.filter(sent_at__isnull=True, attempts__lt=5,
        next_attempt_at__lte=now).order_by('pk').values_list('pk', flat=True)[:limit])
    for pk in ids:
        with transaction.atomic():
            job = PushDelivery.objects.select_for_update().filter(pk=pk, sent_at__isnull=True,
                next_attempt_at__lte=timezone.now()).first()
            if not job:
                continue
            job.attempts += 1
            job.next_attempt_at = timezone.now() + timedelta(minutes=2 ** job.attempts)
            job.save(update_fields=['attempts', 'next_attempt_at'])
        subscription = job.subscription
        if not Session.objects.filter(session_key=subscription.session_key, expire_date__gt=timezone.now()).exists():
            subscription.delete()
            continue
        conversation = job.message.conversation
        permitted = (subscription.user.is_active and conversation.tenant_id == subscription.tenant_id
            and can_perform_action(subscription.user, subscription.tenant, 'inbox', 'view')[0])
        muted = ChatPreference.objects.filter(user=subscription.user, conversation=conversation, muted=True).exists()
        if not permitted or muted:
            logger.info('Push delivery %s skipped: permitted=%s muted=%s', pk, permitted, muted)
            job.sent_at = timezone.now()
            job.save(update_fields=['sent_at'])
            continue
        try:
            response = webpush(subscription_info=subscription.subscription,
                data=json.dumps({'title': 'WhatsApp Automation', 'body': 'New message in your business inbox.',
                    'tag': f'inbox-{conversation.pk}',
                    'url': f'/app/inbox?conversation_id={conversation.pk}&notification_tenant={subscription.tenant_id}'}),
                vapid_private_key=settings.WEB_PUSH_PRIVATE_KEY,
                vapid_claims={'sub': settings.WEB_PUSH_SUBJECT}, ttl=300, timeout=10,
                headers={'Urgency': 'high'})
        except WebPushException as exc:
            if exc.response is not None and exc.response.status_code in (404, 410):
                subscription.delete()
            else:
                logger.warning('Push delivery %s failed; attempt %s', pk, job.attempts)
        except Exception:
            logger.warning('Push delivery %s failed; attempt %s', pk, job.attempts)
        else:
            logger.info('Push delivery %s accepted by provider: status=%s', pk, response.status_code)
            job.sent_at = timezone.now()
            job.save(update_fields=['sent_at'])
