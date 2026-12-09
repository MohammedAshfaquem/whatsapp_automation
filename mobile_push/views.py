import hashlib
from uuid import UUID
from django.conf import settings
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.views.decorators.http import require_http_methods
from apps.tenants.spa_api import api_login_required, _parse_body
from .models import Device, Delivery
from .worker import permitted
from .firebase import configured


@api_login_required
@require_http_methods(['POST', 'DELETE'])
def devices(request):
    tenant = getattr(request, 'tenant', None)
    data = _parse_body(request)
    if not isinstance(data, dict):
        return JsonResponse({'error': 'Invalid request'}, status=400)
    try:
        device_id = UUID(str(data.get('device_id')))
        tenant_id = int(data.get('tenant_id'))
    except (ValueError, TypeError):
        return JsonResponse({'error': 'Invalid device or workspace'}, status=400)
    # Unregistration remains possible after permission revocation, but only for its owner.
    if request.method == 'DELETE':
        Device.objects.filter(device_id=device_id, user=request.user, tenant_id=tenant_id).delete()
        return JsonResponse({'ok': True})
    if not tenant or tenant.pk != tenant_id:
        return JsonResponse({'error': 'Workspace mismatch'}, status=403)
    if not permitted(request.user, tenant):
        return JsonResponse({'error': 'Permission denied'}, status=403)
    if not configured():
        return JsonResponse({'error': 'Native FCM is not configured on the server.'}, status=503)
    token = data.get('token')
    if not isinstance(token, str) or not 20 <= len(token) <= 4096 or any(c.isspace() for c in token):
        return JsonResponse({'error': 'Invalid FCM token'}, status=400)
    digest = hashlib.sha256(token.encode()).hexdigest()
    try:
        with transaction.atomic():
            device = Device.objects.select_for_update().filter(device_id=device_id).first()
            if device and device.user_id != request.user.pk:
                return JsonResponse({'error': 'Device belongs to another account. Sign out on that account first.'}, status=409)
            duplicate = Device.objects.filter(token_hash=digest).exclude(device_id=device_id).exists()
            if duplicate:
                return JsonResponse({'error': 'Token already registered to another device'}, status=409)
            if device:
                # Cancel old pending jobs on rotation/workspace/session changes.
                if (device.tenant_id, device.token_hash, device.session_key) != (tenant.pk, digest, request.session.session_key):
                    Delivery.objects.filter(device=device, finished_at__isnull=True).delete()
                device.tenant = tenant
                device.token = token
                device.token_hash = digest
                device.session_key = request.session.session_key
                device.save()
            else:
                Device.objects.create(device_id=device_id, user=request.user, tenant=tenant, token=token,
                    token_hash=digest, session_key=request.session.session_key)
    except IntegrityError:
        return JsonResponse({'error': 'Registration conflict. Retry.'}, status=409)
    return JsonResponse({'ok': True})
