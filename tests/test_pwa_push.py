import base64
import json
from datetime import timedelta
from unittest.mock import patch

import pytest
from django.test import Client
from django.utils import timezone
from apps.chatbot.models import Customer, Conversation, Message, ChatPreference
from apps.tenants.models import PushSubscription, PushDelivery
from apps.tenants.push import process_push, validate_subscription
from tests.test_release3_platform_and_ops import r3_env

pytestmark = pytest.mark.django_db


def payload(endpoint='https://fcm.googleapis.com/fcm/send/test-browser'):
    encode = lambda data: base64.urlsafe_b64encode(data).rstrip(b'=').decode()
    return {'endpoint': endpoint, 'keys': {'p256dh': encode(b'\x04' + b'a' * 64), 'auth': encode(b'b' * 16)}}


@pytest.fixture
def setup(r3_env, settings):
    settings.WEB_PUSH_PUBLIC_KEY = 'test-public-key'
    settings.WEB_PUSH_PRIVATE_KEY = 'test-private-key'
    settings.WEB_PUSH_SUBJECT = 'mailto:test@example.com'
    client = Client()
    client.force_login(r3_env['owner1'])
    result = client.post('/api/push/subscription/', json.dumps(payload()), content_type='application/json')
    assert result.status_code == 200
    customer = Customer.objects.create(tenant=r3_env['t1'], phone_number='+919999777771')
    conversation = Conversation.objects.create(tenant=r3_env['t1'], customer=customer, channel='WHATSAPP')
    return client, conversation, r3_env


def inbound(conversation, **values):
    return Message.objects.create(conversation=conversation, direction='INBOUND', sender_type='CUSTOMER',
        message_text='Private customer text', **values)


def test_manifest_and_worker_are_public():
    client = Client()
    response = client.get('/app/manifest.webmanifest')
    assert response.status_code == 200
    assert response.json()['name'] == 'WhatsApp Automation'
    assert response.json()['scope'] == '/app/'
    worker = client.get('/app/sw.js')
    assert worker.status_code == 200
    assert worker['Service-Worker-Allowed'] == '/app/'
    assert worker['Content-Type'] == 'application/javascript'
    worker.close()


def test_vapid_setup_preserves_keys_and_creates_usable_keypair(tmp_path):
    from django.core.management import call_command
    from dotenv import dotenv_values
    from py_vapid import Vapid
    path = tmp_path / '.env'
    path.write_text('EXISTING_SETTING=preserved\n')
    call_command('configure_web_push', env_file=str(path), subject='mailto:test@example.com')
    values = dotenv_values(path)
    Vapid.from_string(values['WEB_PUSH_PRIVATE_KEY'])
    assert values['EXISTING_SETTING'] == 'preserved'
    call_command('configure_web_push', env_file=str(path), subject='mailto:test@example.com')
    assert dotenv_values(path) == values


@pytest.mark.parametrize('endpoint', [
    'http://fcm.googleapis.com/test', 'https://127.0.0.1/private',
    'https://fcm.googleapis.com.attacker.example/test', 'https://fcm.googleapis.com:8443/test',
    'https://name:password@fcm.googleapis.com/test',
])
def test_push_rejects_arbitrary_network_targets(endpoint):
    with pytest.raises(ValueError):
        validate_subscription(payload(endpoint))


def test_subscriptions_require_authentication_and_csrf(setup):
    client, _, _ = setup
    assert Client().post('/api/push/subscription/', '{}', content_type='application/json').status_code == 401
    protected = Client(enforce_csrf_checks=True)
    protected.force_login(setup[2]['owner1'])
    assert protected.post('/api/push/subscription/', json.dumps(payload()), content_type='application/json').status_code == 403


def test_push_is_durable_private_and_not_duplicated(setup):
    _, conversation, _ = setup
    message = inbound(conversation)
    message.message_text = 'Edited'; message.save()
    assert PushDelivery.objects.count() == 1
    with patch('pywebpush.webpush') as send:
        process_push(); process_push()
    assert send.call_count == 1
    assert send.call_args.kwargs['headers'] == {'Urgency': 'high'}
    data = json.loads(send.call_args.kwargs['data'])
    assert 'Private customer text' not in json.dumps(data)
    assert f'conversation_id={conversation.pk}' in data['url']


def test_muted_chat_and_revoked_membership_do_not_notify(setup):
    _, conversation, env = setup
    inbound(conversation)
    ChatPreference.objects.create(user=env['owner1'], conversation=conversation, muted=True)
    with patch('pywebpush.webpush') as send:
        process_push()
    send.assert_not_called()
    ChatPreference.objects.all().delete()
    inbound(conversation)
    env['t1'].memberships.filter(user=env['owner1']).update(is_active=False)
    with patch('pywebpush.webpush') as send:
        process_push()
    send.assert_not_called()


def test_logout_stops_push(setup):
    client, conversation, _ = setup
    inbound(conversation)
    client.logout()
    with patch('pywebpush.webpush') as send:
        process_push()
    send.assert_not_called()
    assert not PushSubscription.objects.exists()


def test_other_workspace_and_outgoing_messages_do_not_queue(setup):
    _, conversation, env = setup
    Message.objects.create(conversation=conversation, direction='OUTBOUND', sender_type='BOT', message_text='Reply')
    other_customer = Customer.objects.create(tenant=env['t2'], phone_number='+919999777772')
    other = Conversation.objects.create(tenant=env['t2'], customer=other_customer, channel='WHATSAPP')
    inbound(other)
    assert not PushDelivery.objects.exists()


def test_transient_failures_retry_and_expired_subscriptions_are_removed(setup):
    from pywebpush import WebPushException
    from requests import Response
    _, conversation, _ = setup
    inbound(conversation)
    with patch('pywebpush.webpush', side_effect=RuntimeError('provider unavailable')):
        process_push()
    job = PushDelivery.objects.get()
    assert job.attempts == 1 and job.sent_at is None
    PushDelivery.objects.update(next_attempt_at=timezone.now()-timedelta(seconds=1))
    response = Response(); response.status_code = 410
    with patch('pywebpush.webpush', side_effect=WebPushException('gone', response=response)):
        process_push()
    assert not PushSubscription.objects.exists()
