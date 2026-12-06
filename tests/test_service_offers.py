import json
import pytest
from django.contrib.auth.models import User
from django.core.management import call_command
from django.test import override_settings

from apps.chatbot.conversation_service import ConversationService
from apps.services.models import PriceType, Service, ServiceOffer, ServiceOfferPlan
from apps.services.offers import NO_ACTIVE_OFFERS_TEXT, get_active_offers, get_offers_formatted_text
from apps.tenants.models import (
    MembershipRole, PlanTier, SubscriptionStatus, Tenant, TenantMembership,
    TenantSubscription, UserSecurityProfile,
)


@pytest.fixture
def offers_setup(db):
    plan, _ = PlanTier.objects.get_or_create(
        code='enterprise_offers_test',
        defaults={
            'name': 'Enterprise Offers Test',
            'max_contacts': 5000,
            'max_documents': 20,
            'max_staff': 10,
            'max_services': 20,
            'monthly_message_allowance': 10000,
            'enabled_modules': [
                'contacts_companies', 'deals_pipelines', 'tasks_followups',
                'shared_inbox', 'ai_assistant', 'team_management', 'reports',
            ],
        },
    )
    tenant = Tenant.objects.create(name='Neoriz Solutions', slug='neoriz-offers-test', is_active=True)
    TenantSubscription.objects.create(tenant=tenant, effective_plan=plan, status=SubscriptionStatus.ACTIVE)
    user = User.objects.create_user(username='neoriz_owner', password='StrongPassword123!')
    sec = UserSecurityProfile.get_or_create_for_user(user)
    sec.email_verified = True
    sec.save()
    TenantMembership.objects.create(tenant=tenant, user=user, role=MembershipRole.OWNER, is_active=True)
    service = Service.objects.create(
        tenant=tenant,
        name='Website Development',
        category='IT & Digital Services',
        price_type=PriceType.INSPECTION_REQUIRED,
        is_active=True,
    )
    return {'tenant': tenant, 'user': user, 'service': service}


def _create_website_offer(tenant, service, *, is_active=False):
    offer = ServiceOffer.objects.create(
        tenant=tenant,
        service=service,
        title='Website Offer',
        description='Special promotional website packages for businesses.',
        is_active=is_active,
    )
    ServiceOfferPlan.objects.create(offer=offer, name='Basic', price_amount=3499, sort_order=1, description='Starter website')
    ServiceOfferPlan.objects.create(offer=offer, name='Business', price_amount=6499, sort_order=2, description='Multi-page SEO website')
    ServiceOfferPlan.objects.create(offer=offer, name='Premium', price_amount=9999, sort_order=3, description='Custom website + integrations')
    return offer


@pytest.mark.django_db
def test_offline_offer_reports_no_offers_running(offers_setup):
    tenant = offers_setup['tenant']
    service = offers_setup['service']
    _create_website_offer(tenant, service, is_active=False)

    assert not get_active_offers(tenant=tenant).exists()
    assert get_offers_formatted_text(tenant=tenant) == NO_ACTIVE_OFFERS_TEXT

    with override_settings(BUSINESS_INDUSTRY='it'):
        res = ConversationService.process_message('+919876543210', 'any website offer?', tenant=tenant)
    assert 'no offers running' in res['reply'].lower()
    assert '3,499' not in res['reply']


@pytest.mark.django_db
def test_live_website_offer_returns_basic_business_premium_plans(offers_setup):
    tenant = offers_setup['tenant']
    service = offers_setup['service']
    _create_website_offer(tenant, service, is_active=True)

    assert get_active_offers(tenant=tenant).count() == 1
    with override_settings(BUSINESS_INDUSTRY='it'):
        res = ConversationService.process_message('+919876543211', 'website offer?', tenant=tenant)

    reply = res['reply']
    assert 'Website Offer' in reply
    assert 'Basic' in reply and '3,499' in reply
    assert 'Business' in reply and '6,499' in reply
    assert 'Premium' in reply and '9,999' in reply


@pytest.mark.django_db
def test_configure_neoriz_seeds_offline_website_offer_with_three_plans():
    with override_settings(BUSINESS_INDUSTRY='it'):
        call_command('configure_neoriz')

    offer = ServiceOffer.objects.filter(title='Website Offer').first()
    assert offer is not None
    assert offer.is_active is False
    plan_names = list(offer.plans.order_by('sort_order').values_list('name', flat=True))
    assert plan_names == ['Basic', 'Business', 'Premium']


@pytest.mark.django_db
def test_service_offers_spa_api_crud_and_availability_toggle(client, offers_setup):
    tenant = offers_setup['tenant']
    user = offers_setup['user']
    service = offers_setup['service']
    client.force_login(user)
    headers = {'HTTP_X_TENANT_SLUG': tenant.slug}

    # Create Website Offer (offline) with Basic, Business, Premium plans
    create_payload = {
        'title': 'Website Offer',
        'service_id': service.id,
        'description': 'Website packages',
        'is_active': False,
        'plans': [
            {'name': 'Basic', 'price_amount': '3499', 'description': 'Starter site'},
            {'name': 'Business', 'price_amount': '6499', 'description': 'Business site'},
            {'name': 'Premium', 'price_amount': '9999', 'description': 'Premium site'},
        ],
    }
    res = client.post(
        '/api/services/offers/',
        data=json.dumps(create_payload),
        content_type='application/json',
        **headers,
    )
    assert res.status_code == 201
    offer_data = res.json()['offer']
    offer_id = offer_data['id']
    assert offer_data['is_active'] is False
    assert [p['name'] for p in offer_data['plans']] == ['Basic', 'Business', 'Premium']

    # Default list excludes offline offers; active_count is 0
    list_res = client.get('/api/services/offers/', **headers)
    assert list_res.status_code == 200
    assert list_res.json()['count'] == 0
    assert list_res.json()['active_count'] == 0

    # include_inactive=1 returns the offline offer
    all_res = client.get('/api/services/offers/?include_inactive=1', **headers)
    assert all_res.status_code == 200
    assert all_res.json()['count'] == 1

    # Toggle offer Live
    toggle_res = client.patch(
        f'/api/services/offers/{offer_id}/availability/',
        data=json.dumps({'is_active': True}),
        content_type='application/json',
        **headers,
    )
    assert toggle_res.status_code == 200
    assert toggle_res.json()['is_active'] is True

    # Now default list shows 1 active offer
    live_res = client.get('/api/services/offers/', **headers)
    assert live_res.status_code == 200
    assert live_res.json()['active_count'] == 1
    assert live_res.json()['count'] == 1


@pytest.mark.django_db
def test_service_select_and_check_price_show_live_offer_only_when_active(offers_setup):
    tenant = offers_setup['tenant']
    service = offers_setup['service']
    offer = _create_website_offer(tenant, service, is_active=False)

    with override_settings(BUSINESS_INDUSTRY='it'):
        sel_offline = ConversationService.process_message('+919876543212', f'service_{service.id}', tenant=tenant)
        assert all(opt['id'] != f'check_offer_{service.id}' for opt in (sel_offline.get('options') or []))
        price_offline = ConversationService.process_message('+919876543212', f'check_price_{service.id}', tenant=tenant)
        assert 'Website Offer' not in price_offline['reply']

        offer.is_active = True
        offer.save(update_fields=['is_active'])

        sel_live = ConversationService.process_message('+919876543213', f'service_{service.id}', tenant=tenant)
        assert any(opt['id'] == f'check_offer_{service.id}' for opt in (sel_live.get('options') or []))

        offer_btn_res = ConversationService.process_message('+919876543213', f'check_offer_{service.id}', tenant=tenant)
        assert 'Website Offer' in offer_btn_res['reply']
        assert 'Basic' in offer_btn_res['reply'] and 'Business' in offer_btn_res['reply'] and 'Premium' in offer_btn_res['reply']

        price_live = ConversationService.process_message('+919876543213', f'check_price_{service.id}', tenant=tenant)
        assert 'Website Offer' in price_live['reply']
        assert 'Basic' in price_live['reply'] and 'Business' in price_live['reply'] and 'Premium' in price_live['reply']


@pytest.mark.django_db
def test_it_greeting_excludes_products_and_booking_status_excludes_technician(offers_setup):
    tenant = offers_setup['tenant']
    service = offers_setup['service']
    from datetime import date
    from apps.bookings.models import Booking, BookingStatus
    from apps.chatbot.models import Customer

    customer = Customer.objects.create(tenant=tenant, phone_number='+919876543299', name='Rizal')
    Booking.objects.create(
        tenant=tenant,
        customer=customer,
        service=service,
        status=BookingStatus.PENDING,
        preferred_date=date(2026, 12, 8),
        preferred_time_slot='morning',
    )

    with override_settings(BUSINESS_INDUSTRY='it'):
        greeting_res = ConversationService.process_message('+919876543299', 'hi', tenant=tenant)
        assert 'TABLO' not in greeting_res['reply']
        assert 'WhatsApp Automation' not in greeting_res['reply']
        assert 'new customer' in greeting_res['reply'].lower()

        status_res = ConversationService.process_message('+919876543299', 'Check Status', tenant=tenant)
        assert 'technician' not in status_res['reply'].lower()
        assert 'talk to team' in status_res['reply'].lower()


@pytest.mark.django_db
def test_whatsapp_handover_reply_is_not_suppressed(offers_setup, monkeypatch):
    tenant = offers_setup['tenant']
    from apps.whatsapp.events import process_events
    from apps.whatsapp.models import WhatsAppDelivery

    sent_texts = []

    def fake_send_text(recipient_phone, message_text, tenant=None):
        sent_texts.append((recipient_phone, message_text))
        return True, 'wamid.test.handover'

    monkeypatch.setattr('apps.whatsapp.whatsapp_client.WhatsAppClient.send_text_message', fake_send_text)
    monkeypatch.setattr('apps.whatsapp.whatsapp_client.WhatsAppClient.send_interactive_options', lambda *a, **kw: (True, 'wamid.btn'))
    monkeypatch.setattr('apps.whatsapp.whatsapp_client.WhatsAppClient.send_typing_indicator', lambda *a, **kw: None)

    payload = {
        'object': 'whatsapp_business_account',
        'entry': [{
            'id': 'waba_1',
            'changes': [{
                'field': 'messages',
                'value': {
                    'metadata': {'phone_number_id': 'pn_1'},
                    'contacts': [{'wa_id': '919876543288', 'profile': {'name': 'Rizal'}}],
                    'messages': [{
                        'id': 'wamid.inbound.handover.1',
                        'from': '919876543288',
                        'timestamp': '1765000000',
                        'type': 'text',
                        'text': {'body': 'talk to team'},
                    }],
                },
            }],
        }],
    }
    with override_settings(BUSINESS_INDUSTRY='it'):
        res = process_events(payload, tenant=tenant)
    assert res['processed'] == 1
    assert len(sent_texts) == 1
    assert WhatsAppDelivery.objects.filter(tenant=tenant, status='SENT').exists()


@pytest.mark.django_db
def test_it_greeting_shows_explore_products_menu_and_product_details(offers_setup):
    tenant = offers_setup['tenant']
    from apps.business.models import Product

    prod = Product.objects.create(
        tenant=tenant,
        name='TABLO',
        slug='tablo-test',
        tagline='Self-Ordering & Counter-Collection Software',
        description='QR ordering for restaurants.',
        is_active=True,
    )

    with override_settings(BUSINESS_INDUSTRY='it'):
        greet = ConversationService.process_message('+919876543277', 'hi', tenant=tenant)
        option_ids = [o['id'] for o in (greet.get('options') or [])]
        assert option_ids == ['customer_type_new', 'customer_type_existing']
        assert greet['interactive']['type'] == 'button'

        lang_new = ConversationService.process_message('+919876543277', 'customer_type_new', tenant=tenant)
        assert [o['id'] for o in (lang_new.get('options') or [])] == [
            'set_lang_new_en', 'set_lang_new_ml', 'set_lang_new_manglish', 'set_lang_new_hi',
        ]
        assert lang_new['interactive']['type'] == 'list'

        new_menu = ConversationService.process_message('+919876543277', 'set_lang_new_en', tenant=tenant)
        new_ids = [o['id'] for o in (new_menu.get('options') or [])]
        assert 'view_services' in new_ids
        assert 'view_products' in new_ids
        assert 'change_language' in new_ids
        assert 'book' in new_ids
        assert new_menu['interactive']['type'] == 'list'

        lang_existing = ConversationService.process_message('+919876543277', 'customer_type_existing', tenant=tenant)
        assert [o['id'] for o in (lang_existing.get('options') or [])] == [
            'set_lang_existing_en', 'set_lang_existing_ml', 'set_lang_existing_manglish', 'set_lang_existing_hi',
        ]

        existing_menu = ConversationService.process_message('+919876543277', 'set_lang_existing_ml', tenant=tenant)
        assert 'മലയാള' in existing_menu['reply']
        existing_ids = [o['id'] for o in (existing_menu.get('options') or [])]
        assert existing_ids == ['booking status', 'support_technical', 'support_billing', 'book', 'talk to agent', 'change_language', 'main menu']
        ConversationService.process_message('+919876543277', 'set_lang_en', tenant=tenant)

        tech_res = ConversationService.process_message('+919876543277', 'support_technical', tenant=tenant)
        assert 'technical issue' in tech_res['reply'].lower()

        plist = ConversationService.process_message('+919876543277', 'view_products', tenant=tenant)
        assert any(o['id'] == f'product_{prod.id}' for o in (plist.get('options') or []))

        pdetail = ConversationService.process_message('+919876543277', f'product_{prod.id}', tenant=tenant)
        assert 'TABLO' in pdetail['reply']
        assert 'Self-Ordering' in pdetail['reply']
