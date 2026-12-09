"""Platform-only diagnostics. Explicit schemas intentionally exclude content and credentials."""
import json
import re
from hashlib import sha256
from functools import wraps
from django import forms
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.validators import validate_email
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.http import JsonResponse
from django.urls import reverse
from apps.whatsapp.models import WhatsAppDelivery, WhatsAppWebhookLog, WhatsAppConfig
from apps.chatbot.models import Customer, Conversation
from apps.bookings.models import Booking
from apps.services.models import Service
from apps.business.models import Product
from apps.crm.models import WhatsAppTemplate
from .models import (
    AccountActivationToken, AuditLogAction, ClientOnboarding, PlatformOperatorRole,
    Tenant, TenantAuditLog, TenantMembership, TenantRole, UserSecurityProfile,
)
from .onboarding_service import revoke_user_sessions
from .platform_auth import can_platform_access, get_platform_role, is_platform_operator

User = get_user_model()
# model, response fields, searchable fields, status field
RESOURCES = {
    'deliveries': (WhatsAppDelivery, ('id','recipient_phone','status','provider_message_id','attempts','created_at','updated_at'), ('recipient_phone','provider_message_id'), 'status'),
    'webhooks': (WhatsAppWebhookLog, ('id','event_type','whatsapp_message_id','sender_phone','is_processed','created_at'), ('whatsapp_message_id','sender_phone','event_type'), 'is_processed'),
    'contacts': (Customer, ('id','name','email','phone_number','lifecycle_status','source','owner_id','created_at'), ('name','email','phone_number'), 'lifecycle_status'),
    'conversations': (Conversation, ('id','customer_id','channel','status','assigned_staff_id','last_message_at','created_at'), ('customer__name','customer__phone_number'), 'status'),
    'bookings': (Booking, ('id','customer_id','service_id','product_id','request_type','status','preferred_date','created_at'), ('customer__name','customer__phone_number'), 'status'),
    'services': (Service, ('id','name','category','price_type','price_amount','currency','is_active','created_at'), ('name','category'), 'is_active'),
    'products': (Product, ('id','name','is_active','created_at'), ('name',), 'is_active'),
    'templates': (WhatsAppTemplate, ('id','name','category','language','meta_status','created_at'), ('name','category'), 'meta_status'),
    'configurations': (WhatsAppConfig, ('id','is_enabled','updated_at'), (), 'is_enabled'),
    'users': (User, ('id','username','email','is_active','is_superuser'), ('username','email','first_name','last_name'), 'is_active'),
}


def _error(message, status=400):
    return JsonResponse({'error': message}, status=status)


def _platform_only(view):
    @wraps(view)
    def wrapped(request, *args, **kwargs):
        if not request.user.is_authenticated or not request.user.is_active or not is_platform_operator(request.user):
            return _error('Platform administrator access required.', 403)
        return view(request, *args, **kwargs)
    return wrapped


def sanitize_error(value):
    """Remove credential assignments, bearer tokens and URLs from provider diagnostics."""
    value = str(value or '')[:4000]
    value = re.sub(r"""(?ix)(["']?(?:access_token|refresh_token|verify_token|app_secret|client_secret|api_key|authorization|password|token)["']?\s*[:=]\s*)(["'])(?:\\.|(?!\2).)*?\2""", r'\1[redacted]', value)
    value = re.sub(r'(?i)bearer\s+[^\s,;\"\']+', 'Bearer [redacted]', value)
    value = re.sub(r'''(?ix)(["']?(?:access_token|refresh_token|verify_token|app_secret|client_secret|api_key|authorization|password|token)["']?\s*[:=]\s*)["']?[^\s,;}"']+["']?''', r'\1[redacted]', value)
    value = re.sub(r'https?://[^\s]+', '[url redacted]', value)
    value = re.sub(r'\bEAA[A-Za-z0-9_-]{12,}\b', '[redacted]', value)
    return value


def _serialize(obj, resource, detail=False):
    fields = RESOURCES[resource][1]
    item = {field: getattr(obj, field) for field in fields}
    if resource == 'users':
        p_role = get_platform_role(obj)
        memberships = list(obj.tenant_memberships.all())
        item.update(full_name=obj.get_full_name(), role='PLATFORM_ADMIN' if (obj.is_superuser or p_role) else 'USER', platform_role=p_role, workspaces=[{
            'tenant_id': m.tenant_id, 'tenant_name': m.tenant.name, 'role': m.role, 'is_active': m.is_active,
        } for m in memberships])
        item['client_setup_pending'] = _client_setup_pending(obj, memberships, p_role)
        item['admin_setup_pending'] = _admin_setup_pending(obj, memberships, p_role)
        item['awaiting_workspace'] = bool(
            not memberships and getattr(getattr(obj, 'security_profile', None), 'admin_provisioned_client', False)
        )
    else:
        item.update(tenant_id=obj.tenant_id, tenant_name=obj.tenant.name if obj.tenant_id else None,
                    tenant_url=f'/platform/tenants/{obj.tenant_id}' if obj.tenant_id else None)
    if resource == 'configurations':
        item.update(phone_number_id_masked=('***'+obj.phone_number_id[-4:]) if obj.phone_number_id else '',
                    business_account_id_masked=('***'+obj.business_account_id[-4:]) if obj.business_account_id else '',
                    has_access_token=bool(obj.access_token), has_app_secret=bool(obj.app_secret), has_verify_token=bool(obj.verify_token))
    if detail and resource == 'deliveries':
        payload_type = obj.payload.get('type') if isinstance(obj.payload, dict) else None
        item.update(last_error=sanitize_error(obj.last_error), quota_reserved=obj.quota_reserved,
                    payload_type=payload_type if payload_type in ('text','template','image','audio','video','document','interactive','reaction','location','contacts','sticker') else 'unknown')
    if detail and resource == 'webhooks':
        item['error_message'] = sanitize_error(obj.error_message)
    return item


def _query(resource):
    model = RESOURCES[resource][0]
    query = model.objects.all()
    return query.select_related('security_profile').prefetch_related('tenant_memberships__tenant') if resource == 'users' else query.select_related('tenant')


class PlatformAccountForm(forms.Form):
    full_name = forms.CharField(max_length=150)
    email = forms.EmailField(max_length=254)
    role = forms.ChoiceField(choices=[('CLIENT', 'Client'), ('SUPER_ADMIN', 'Super admin')])
    password = forms.CharField(required=False, strip=False, max_length=128, widget=forms.PasswordInput)


def _client_setup_pending(user, memberships, platform_role):
    return (
        user.is_active and not user.is_staff and not user.is_superuser and not platform_role
        and bool(user.email) and not user.has_usable_password() and len(memberships) == 1
        and memberships[0].is_active and memberships[0].tenant.is_active
    )


def _admin_setup_pending(user, memberships, platform_role):
    return (
        user.is_active and user.is_superuser and platform_role == PlatformOperatorRole.SUPER_ADMIN
        and bool(user.email) and not user.has_usable_password() and not memberships
    )


def _setup_link(request, user, workspace=None):
    token = AccountActivationToken.create_for_user(user)
    return {
        'activation_url': request.build_absolute_uri(reverse('activate-account', args=[token.token])),
        'expires_at': token.expires_at.isoformat(),
        'email': user.email,
        'workspace': workspace.name if workspace else None,
    }


def _create_account(request):
    allowed, reason = can_platform_access(request.user, 'users', write=True)
    if not allowed:
        return _error(reason, 403)
    try:
        data = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        return _error('Invalid JSON.')
    required_fields = {'full_name', 'email', 'role'}
    if not isinstance(data, dict) or not required_fields <= data.keys() or data.keys() - required_fields - {'password'}:
        return _error('Provide a name, email and account role.')
    form = PlatformAccountForm(data)
    if not form.is_valid():
        return _error(' '.join(error for errors in form.errors.values() for error in errors))

    values = form.cleaned_data
    super_admin = values['role'] == PlatformOperatorRole.SUPER_ADMIN
    if super_admin and not request.user.is_superuser:
        return _error('Only a Django superuser can create another Super admin.', 403)
    email = values['email'].lower()
    first_name, _, last_name = values['full_name'].partition(' ')
    # This stable identifier makes concurrent provisioning for the same email conflict
    # on the existing unique username constraint. Clients sign in with their email.
    username = f"user_{sha256(email.encode()).hexdigest()}"
    password = None
    if 'password' in data:
        if not isinstance(data['password'], str) or not values['password']:
            return _error('Enter a password for the new account.')
        password = values['password']
        try:
            validate_password(password, User(username=username, email=email, first_name=first_name, last_name=last_name))
        except ValidationError as exc:
            return _error(' '.join(exc.messages))
    try:
        with transaction.atomic():
            if User.objects.filter(Q(email__iexact=email) | Q(username__iexact=email) | Q(security_profile__internal_identifier__iexact=email)).exists():
                return _error('An account already uses this email address.', 409)
            user = User.objects.create_user(
                username=username, email=email, first_name=first_name, last_name=last_name, password=password,
                is_active=super_admin, is_staff=super_admin, is_superuser=super_admin,
            )
            UserSecurityProfile.objects.create(
                user=user, skip_mailbox_gate=True, admin_provisioned_client=not super_admin,
                platform_role=PlatformOperatorRole.SUPER_ADMIN if super_admin else '',
            )
            setup = _setup_link(request, user) if super_admin and not user.has_usable_password() else {}
            TenantAuditLog.objects.create(
                actor=request.user,
                action=AuditLogAction.OPERATOR_ROLE_CHANGED if super_admin else AuditLogAction.STAFF_CREATED,
                summary='Created a Super admin account.' if super_admin else 'Created a client account awaiting workspace assignment.',
                details={'target_user_id': user.pk, 'role': values['role']},
            )
    except IntegrityError:
        return _error('The account could not be created. Check whether this email is already in use.', 409)

    response = JsonResponse({'item': _serialize(user, 'users'), **setup}, status=201)
    response['Cache-Control'] = 'no-store'
    return response


def unassigned_client_accounts():
    return User.objects.filter(
        security_profile__admin_provisioned_client=True,
        security_profile__platform_role='',
        is_superuser=False, is_staff=False, is_active=False,
        tenant_memberships__isnull=True,
    ).exclude(email='')


@_platform_only
def platform_unassigned_clients(request):
    if request.method != 'GET':
        return _error('Method not allowed.', 405)
    if not request.user.is_superuser:
        return _error('Super Admin access required.', 403)
    users = unassigned_client_accounts().order_by('first_name', 'last_name', 'email')
    return JsonResponse({'clients': [
        {'id': user.pk, 'name': user.get_full_name(), 'email': user.email}
        for user in users
    ]})


@_platform_only
def platform_assign_client_owner(request, tenant_id):
    if request.method != 'POST':
        return _error('Method not allowed.', 405)
    if not request.user.is_superuser:
        return _error('Super Admin access required.', 403)
    try:
        data = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        return _error('Invalid JSON.')
    user_id = data.get('client_user_id') if isinstance(data, dict) else None
    if type(user_id) is not int or not 0 < user_id <= 9223372036854775807:
        return _error('Select a client account.')

    with transaction.atomic():
        tenant = Tenant.objects.select_for_update().filter(pk=tenant_id).first()
        if not tenant:
            return _error('Workspace not found.', 404)
        if not tenant.is_active:
            return _error('Activate the workspace before assigning an owner.', 409)
        if tenant.memberships.filter(role=TenantRole.OWNER, is_active=True).exists():
            return _error('This workspace already has an owner.', 409)
        owner = User.objects.select_for_update().filter(pk=user_id).first()
        if not owner or not unassigned_client_accounts().filter(pk=owner.pk).exists():
            return _error('Select a client account that is still awaiting a workspace.', 409)

        TenantMembership.objects.create(tenant=tenant, user=owner, role=TenantRole.OWNER)
        owner.is_active = True
        owner.save(update_fields=['is_active'])
        setup = {} if owner.has_usable_password() else _setup_link(request, owner, tenant)
        TenantAuditLog.objects.create(
            tenant=tenant, actor=request.user, action=AuditLogAction.MEMBERSHIP_ADDED,
            summary='Assigned a client account as workspace owner.',
            details={'target_user_id': owner.pk, 'role': TenantRole.OWNER},
        )
    response = JsonResponse({'owner_email': owner.email, 'owner_username': owner.username, **setup}, status=201)
    response['Cache-Control'] = 'no-store'
    return response


@_platform_only
def platform_operations(request, resource):
    if request.method != 'GET' and not (resource == 'users' and request.method == 'POST'):
        return _error('Method not allowed.', 405)
    if resource not in RESOURCES:
        return _error('Unknown resource.', 404)
    if resource != 'users':
        return _error('WhatsApp and business operations are managed inside the client workspace.', 403)
    if request.method == 'POST':
        return _create_account(request)
    try:
        page = int(request.GET.get('page', 1))
        page_size = min(int(request.GET.get('page_size', 25)), 100)
        if page < 1 or page_size < 1:
            raise ValueError
        tenant = request.GET.get('tenant') or request.GET.get('tenant_id') or None
        if tenant is not None:
            tenant = int(tenant)
            if tenant < 1:
                raise ValueError
    except (ValueError, TypeError):
        return _error('Invalid pagination or tenant filter.')
    query = _query(resource)
    if tenant is not None:
        query = query.filter(**({'tenant_memberships__tenant_id':tenant} if resource == 'users' else {'tenant_id':tenant})).distinct()
    status = request.GET.get('status', '').strip()
    status_field = RESOURCES[resource][3]
    if status:
        if status_field in ('is_active','is_processed','is_enabled'):
            if status.lower() not in ('true','false','1','0','active','inactive','processed','pending'):
                return _error('Invalid status filter.')
            status = status.lower() in ('true','1','active','processed')
        query = query.filter(**{status_field:status})
    search = request.GET.get('q', '').strip()[:200]
    if search:
        clause = Q(pk=int(search)) if search.isdecimal() else Q(pk__in=[])
        for field in RESOURCES[resource][2]:
            clause |= Q(**{field+'__icontains':search})
        query = query.filter(clause)
    total = query.count()
    rows = query.order_by('-pk')[(page-1)*page_size:page*page_size]
    return JsonResponse({'resource':resource, 'items':[_serialize(obj,resource) for obj in rows], 'total':total, 'page':page, 'page_size':page_size})


@_platform_only
def platform_client_user_activation(request, pk):
    if request.method != 'POST':
        return _error('Method not allowed.', 405)
    allowed, reason = can_platform_access(request.user, 'users', write=True)
    if not allowed:
        return _error(reason, 403)
    with transaction.atomic():
        user = User.objects.select_for_update().filter(pk=pk).first()
        if not user:
            return _error('User not found.', 404)
        memberships = list(user.tenant_memberships.select_related('tenant'))
        role = get_platform_role(user)
        workspace = None
        if _admin_setup_pending(user, memberships, role):
            if not request.user.is_superuser:
                return _error('Only a Django superuser can reissue this link.', 403)
        elif _client_setup_pending(user, memberships, role):
            onboarding = ClientOnboarding.objects.filter(owner_user=user).first()
            if onboarding and not onboarding.allows_manual_owner_setup:
                return _error('Use the workspace owner setup flow for this account.', 409)
            workspace = memberships[0].tenant
        else:
            return _error('A setup link requires an assigned, pending account.', 409)
        setup = _setup_link(request, user, workspace)
        TenantAuditLog.objects.create(
            tenant=workspace, actor=request.user, action='CREDENTIALS_UPDATED',
            summary='Reissued an account setup link.', details={'target_user_id': user.pk},
        )
    response = JsonResponse(setup)
    response['Cache-Control'] = 'no-store'
    return response


@_platform_only
def platform_operation_detail(request, resource, pk):
    if resource not in RESOURCES:
        return _error('Unknown resource.', 404)
    if resource != 'users':
        return _error('WhatsApp and business operations are managed inside the client workspace.', 403)
    if request.method not in ('GET','PATCH') or (request.method == 'PATCH' and resource != 'users'):
        return _error('Method not allowed.', 405)
    try:
        pk = int(pk)
    except (ValueError, TypeError):
        return _error('Resource not found.', 404)
    if request.method == 'GET':
        obj = _query(resource).filter(pk=pk).first()
        return JsonResponse({'item':_serialize(obj,resource,True)}) if obj else _error('Resource not found.',404)
    try:
        data = json.loads(request.body)
    except (ValueError, UnicodeDecodeError):
        return _error('Invalid JSON.')
    allowed = {'username', 'full_name', 'email', 'is_active', 'platform_role'}
    if not isinstance(data, dict) or not data or set(data)-allowed:
        return _error('Only username, full_name, email, is_active and platform_role may be updated.')
    can_edit_users, edit_reason = can_platform_access(request.user, 'users', write=True)
    if not can_edit_users:
        return _error(edit_reason, 403)
    if 'platform_role' in data:
        can_roles, role_reason = can_platform_access(request.user, 'operator_roles', write=True)
        if not can_roles:
            return _error(role_reason, 403)
        if not isinstance(data['platform_role'], str) or (data['platform_role'] and data['platform_role'] not in PlatformOperatorRole.values):
            return _error('Invalid platform_role. Choose SUPER_ADMIN, SUPPORT, BILLING, READ_ONLY, or blank.')
    for field in ('username','full_name','email'):
        if field in data and not isinstance(data[field], str):
            return _error('Identity fields must be strings.')
    if 'is_active' in data and type(data['is_active']) is not bool:
        return _error('is_active must be a boolean.')
    try:
        with transaction.atomic():
            # Lock active platform identities as well as the target before disabling an account.
            list(User.objects.select_for_update().filter(is_superuser=True, is_active=True).order_by('pk'))
            obj = User.objects.select_for_update().filter(pk=pk).first()
            if not obj:
                return _error('Resource not found.',404)
            if data.get('is_active') is False:
                if obj.pk == request.user.pk:
                    return _error('You cannot disable your own account.')
                if obj.is_superuser and not User.objects.filter(is_superuser=True,is_active=True).exclude(pk=obj.pk).exists():
                    return _error('The last active platform administrator cannot be disabled.')
            if 'platform_role' in data:
                if UserSecurityProfile.objects.filter(user=obj, admin_provisioned_client=True).exists():
                    return _error('Client accounts cannot be assigned a platform role.')
                new_role = data['platform_role']
                if obj.pk == request.user.pk and new_role != PlatformOperatorRole.SUPER_ADMIN:
                    return _error('You cannot remove your own SUPER_ADMIN platform role.')
                if obj.is_superuser and new_role not in ('', PlatformOperatorRole.SUPER_ADMIN):
                    if not User.objects.filter(is_superuser=True, is_active=True).exclude(pk=obj.pk).exists():
                        return _error('The last active SUPER_ADMIN cannot be demoted.')
            if 'username' in data:
                obj.username = data['username'].strip()
                if not obj.username:
                    return _error('Username is required.')
            if 'full_name' in data:
                parts = data['full_name'].strip().split(' ',1)
                obj.first_name, obj.last_name = parts[0], parts[1] if len(parts)>1 else ''
            if 'email' in data:
                previous_email = obj.email
                obj.email = data['email'].strip()
                if obj.email:
                    validate_email(obj.email)
                if not obj.has_usable_password() and obj.email.lower() != previous_email.lower():
                    AccountActivationToken.objects.filter(user=obj, is_used=False).update(is_used=True)
            if 'is_active' in data:
                obj.is_active = data['is_active']
                if not obj.is_active:
                    revoke_user_sessions(obj)
            if 'platform_role' in data:
                new_role = data['platform_role']
                sec = UserSecurityProfile.get_or_create_for_user(obj)
                sec.platform_role = new_role
                sec.save(update_fields=['platform_role', 'updated_at'])
                if new_role and not obj.is_staff:
                    obj.is_staff = True
            obj.full_clean(exclude=['password'])
            obj.save()
            TenantAuditLog.objects.create(
                actor=request.user,
                action=AuditLogAction.OPERATOR_ROLE_CHANGED if 'platform_role' in data else 'USER_UPDATED',
                summary='Platform administrator updated user identity or operator role.',
                details={'user_id': obj.pk, 'fields': sorted(data)},
            )
    except (ValidationError, IntegrityError):
        return _error('Invalid identity fields or username already in use.')
    return JsonResponse({'item':_serialize(_query('users').get(pk=pk),'users')})


@_platform_only
def platform_user_revoke_sessions(request, pk):
    """Super Admin: immediately revoke all active DB-backed sessions for an operator or user."""
    if request.method != 'POST':
        return _error('Method not allowed.', 405)
    allowed, reason = can_platform_access(request.user, 'session_revoke', write=True)
    if not allowed:
        return _error(reason, 403)
    try:
        pk = int(pk)
    except (ValueError, TypeError):
        return _error('Resource not found.', 404)
    obj = User.objects.filter(pk=pk).first()
    if not obj:
        return _error('Resource not found.', 404)
    keep_key = request.session.session_key if obj.pk == request.user.pk else None
    revoked_count = revoke_user_sessions(obj, keep_session_key=keep_key)
    TenantAuditLog.objects.create(
        actor=request.user,
        action='USER_UPDATED',
        summary=f"Revoked {revoked_count} active session(s) for @{obj.username}",
        details={'user_id': obj.pk, 'revoked_sessions': revoked_count},
    )
    return JsonResponse({'status': 'revoked', 'user_id': obj.pk, 'revoked_sessions': revoked_count})
