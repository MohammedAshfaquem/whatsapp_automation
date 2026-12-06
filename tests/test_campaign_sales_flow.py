import json
from decimal import Decimal
from unittest.mock import patch

import pytest
from django.test import override_settings
from django.urls import reverse
from django.contrib.auth.models import User

from apps.chatbot.conversation_service import ConversationService
from apps.chatbot.intent_service import IntentService, IntentType
from apps.chatbot.models import Conversation, Customer
from apps.crm.models import Deal, DealStage, Pipeline, Quote, QuoteStatus
from apps.knowledge_base.models import FAQ, KnowledgeDocument
from apps.knowledge_base.synchronization import KnowledgeSynchronizer
from apps.services.models import PriceType, Service
from apps.tenants.context import tenant_context
from apps.tenants.models import (
    MembershipRole,
    PlanTier,
    SubscriptionStatus,
    Tenant,
    TenantMembership,
    TenantSubscription,
    UserSecurityProfile,
)
from apps.whatsapp.events import process_events


@pytest.fixture
def campaign_setup(db):
    plan, _ = PlanTier.objects.get_or_create(
        code='enterprise_campaign_test',
        defaults={
            'name': 'Enterprise Campaign Test',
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
    superadmin = User.objects.create_superuser('camp_super', 'super@camp.test', 'SuperPass123!')
    UserSecurityProfile.get_or_create_for_user(superadmin)

    tenant_a = Tenant.objects.create(name='Neoriz Test', slug='neoriz-test')
    TenantSubscription.objects.create(
        tenant=tenant_a, effective_plan=plan, status=SubscriptionStatus.ACTIVE
    )
    owner_a = User.objects.create_user('camp_owner_a', 'ownera@camp.test', 'OwnerPass123!')
    sec_a = UserSecurityProfile.get_or_create_for_user(owner_a)
    sec_a.email_verified = True
    sec_a.save()
    TenantMembership.objects.create(tenant=tenant_a, user=owner_a, role=MembershipRole.OWNER)

    tenant_b = Tenant.objects.create(name='Other Test', slug='other-test')
    TenantSubscription.objects.create(
        tenant=tenant_b, effective_plan=plan, status=SubscriptionStatus.ACTIVE
    )
    return {
        'superadmin': superadmin,
        'tenant_a': tenant_a,
        'owner_a': owner_a,
        'tenant_b': tenant_b,
    }


def _login_tenant(client, user, tenant):
    client.force_login(user)
    session = client.session
    session['active_tenant_id'] = tenant.id
    session.save()


def test_service_edit_updates_live_price_and_blocks_cross_tenant(
    client, campaign_setup, django_capture_on_commit_callbacks
):
    tenant_a = campaign_setup['tenant_a']
    tenant_b = campaign_setup['tenant_b']
    svc = Service.objects.create(
        tenant=tenant_a,
        name='Website Development',
        category='IT & Digital Services',
        price_type=PriceType.INSPECTION_REQUIRED,
    )
    other_svc = Service.objects.create(
        tenant=tenant_b,
        name='Other Website',
        price_type=PriceType.FIXED,
        price_amount=Decimal('5000'),
    )
    _login_tenant(client, campaign_setup['owner_a'], tenant_a)

    with patch.object(KnowledgeSynchronizer, 'sync_service', return_value=(True, 'ok')) as sync_mock:
        with django_capture_on_commit_callbacks(execute=True):
            res = client.patch(
                reverse('api-service-detail', args=[svc.id]),
                data=json.dumps({
                    'name': 'Website Development',
                    'category': 'IT & Digital Services',
                    'price_type': PriceType.STARTING_FROM,
                    'price_amount': '3499',
                    'currency': 'INR',
                    'description': 'Starter ₹3,499 | Business ₹6,499 | Premium ₹9,999',
                }),
                content_type='application/json',
            )
    assert res.status_code == 200
    data = res.json()['service']
    assert data['formatted_price'] == '₹3,499 onwards'
    assert '6,499' in data['description']
    sync_mock.assert_called_once()

    # Switching back to INSPECTION_REQUIRED clears stored numeric price_amount cleanly.
    res_inspect = client.patch(
        reverse('api-service-detail', args=[svc.id]),
        data=json.dumps({'price_type': PriceType.INSPECTION_REQUIRED}),
        content_type='application/json',
    )
    assert res_inspect.status_code == 200
    svc.refresh_from_db()
    assert svc.price_amount is None

    # Cross-tenant isolation on edit and platform admin service edit support.
    assert client.patch(
        reverse('api-service-detail', args=[other_svc.id]),
        data=json.dumps({'price_amount': '100'}),
        content_type='application/json',
    ).status_code == 404

    client.force_login(campaign_setup['superadmin'])
    res_platform = client.patch(
        reverse('api-platform-service-detail', args=[tenant_b.id, other_svc.id]),
        data=json.dumps({'price_amount': '6499'}),
        content_type='application/json',
    )
    assert res_platform.status_code == 200
    assert res_platform.json()['service']['formatted_price'] == '₹6,499'


def test_knowledge_faq_and_document_lifecycle_auto_syncs_vectors(
    client, campaign_setup, django_capture_on_commit_callbacks
):
    tenant_a = campaign_setup['tenant_a']
    tenant_b = campaign_setup['tenant_b']
    other_doc = KnowledgeDocument.objects.create(tenant=tenant_b, title='B Policy', content='Other content')
    _login_tenant(client, campaign_setup['owner_a'], tenant_a)

    with patch.object(KnowledgeSynchronizer, 'sync_faq', return_value=(True, 'ok')) as sync_faq, \
         patch.object(KnowledgeSynchronizer, 'sync_document', return_value=(True, 'ok')) as sync_doc, \
         patch('apps.knowledge_base.vector_store.ChromaVectorStore.delete_document', return_value=True) as del_vec:
        with django_capture_on_commit_callbacks(execute=True):
            res_faq = client.post(
                reverse('api-knowledge-faq-create'),
                data=json.dumps({
                    'category': 'Offers',
                    'question': 'What are the Website Offer plans and prices?',
                    'answer': 'Starter ₹3,499, Business ₹6,499, Premium ₹9,999',
                }),
                content_type='application/json',
            )
            assert res_faq.status_code == 201
            faq_id = res_faq.json()['faq']['id']

            res_faq_edit = client.patch(
                reverse('api-knowledge-faq-delete', args=[faq_id]),
                data=json.dumps({'answer': 'Starter ₹3,499 | Business ₹6,499 | Premium ₹9,999 (Updated)'}),
                content_type='application/json',
            )
            assert res_faq_edit.status_code == 200

            res_doc = client.post(
                reverse('api-knowledge-doc-create'),
                data=json.dumps({
                    'title': 'Website Sale Offer Details',
                    'category': 'POLICY',
                    'content': 'Year-End Website Sale: Starter 3499, Business 6499, Premium 9999.',
                }),
                content_type='application/json',
            )
            assert res_doc.status_code == 201
            doc_id = res_doc.json()['document']['id']

            res_doc_edit = client.patch(
                reverse('api-knowledge-doc-detail', args=[doc_id]),
                data=json.dumps({'content': 'Updated offer valid through Dec 31, 2026.'}),
                content_type='application/json',
            )
            assert res_doc_edit.status_code == 200

            assert client.patch(
                reverse('api-knowledge-doc-detail', args=[other_doc.id]),
                data=json.dumps({'content': 'Hijack'}),
                content_type='application/json',
            ).status_code == 404

            assert client.delete(reverse('api-knowledge-faq-delete', args=[faq_id])).status_code == 200
            assert client.delete(reverse('api-knowledge-doc-detail', args=[doc_id])).status_code == 200

    assert sync_faq.call_count == 2
    assert sync_doc.call_count == 2
    del_vec.assert_any_call(f't{tenant_a.id}_faq_{faq_id}')
    del_vec.assert_any_call(f't{tenant_a.id}_doc_{doc_id}')


def test_offer_faq_and_it_pricing_are_tenant_scoped_across_webhooks(campaign_setup):
    tenant_a = campaign_setup['tenant_a']
    tenant_b = campaign_setup['tenant_b']

    FAQ.objects.create(
        tenant=tenant_a,
        category='Offers',
        question='What are the Website Offer plans and prices?',
        answer='Website Offer: Starter ₹3,499, Business ₹6,499, Premium ₹9,999.',
    )
    Service.objects.create(
        tenant=tenant_a,
        name='Website Development',
        price_type=PriceType.STARTING_FROM,
        price_amount=Decimal('3499'),
        description='Starter ₹3,499 | Business ₹6,499 | Premium ₹9,999',
    )
    Service.objects.create(
        tenant=tenant_b,
        name='Website Development',
        price_type=PriceType.INSPECTION_REQUIRED,
    )

    with tenant_context(tenant_a):
        intent, entity = IntentService.detect_intent('Website offer 3499?')
        assert intent == IntentType.DISCOUNT_ENQUIRY
        assert entity is not None and '3,499' in entity.answer

    with tenant_context(tenant_b):
        intent_b, entity_b = IntentService.detect_intent('any offer?')
        assert intent_b == IntentType.DISCOUNT_ENQUIRY
        assert entity_b is None  # Never leak Tenant A's offer FAQ to Tenant B.

    with override_settings(BUSINESS_INDUSTRY='it'):
        res_a = ConversationService.process_message('+919999000111', 'website price?', tenant=tenant_a)
        assert '3,499' in res_a['reply']
        assert '6,499' in res_a['reply']

        res_b = ConversationService.process_message('+919999000222', 'website price?', tenant=tenant_b)
        assert '3,499' not in res_b['reply']
        assert 'requirements' in res_b['reply'].lower()


def test_meta_ad_referral_webhook_captures_attribution_and_replies_with_live_offer(campaign_setup):
    tenant_a = campaign_setup['tenant_a']
    FAQ.objects.create(
        tenant=tenant_a,
        category='Offers',
        question='What are the Website Offer plans and prices?',
        answer='Updated Website Plans: Starter ₹3,499, Business ₹6,499, Premium ₹9,999.',
    )
    payload = {
        'entry': [{
            'changes': [{
                'value': {
                    'contacts': [{'wa_id': '919876500001', 'profile': {'name': 'Riya'}}],
                    'messages': [{
                        'from': '919876500001',
                        'id': 'wamid.ad.click.1',
                        'timestamp': '1796554000',
                        'type': 'text',
                        'text': {'body': 'Hi'},
                        'referral': {
                            'source_type': 'ad',
                            'source_id': '120299887766',
                            'source_url': 'https://fb.me/website-offer',
                            'headline': 'Year-End Website Offer',
                            'body': 'Website offers 3499 6499 9999',
                            'ctwa_clid': 'ctwa-token-abc',
                        },
                    }],
                },
            }],
        }],
    }

    with override_settings(BUSINESS_INDUSTRY='it'), \
         patch('apps.whatsapp.events.dispatch', return_value=True) as mock_dispatch:
        res = process_events(payload, tenant=tenant_a)

    assert res['processed'] == 1
    assert res['failures'] == 0
    mock_dispatch.assert_called_once()

    customer = Customer.objects.get(tenant=tenant_a, phone_number='+919876500001')
    assert customer.custom_fields['meta_ad_headline'] == 'Year-End Website Offer'
    assert customer.custom_fields['meta_ad_source_id'] == '120299887766'
    assert 'Meta Ad' in customer.tags

    conv = Conversation.objects.get(tenant=tenant_a, customer=customer)
    assert 'Meta Ad click: Year-End Website Offer' in conv.handoff_summary
    bot_msg = conv.messages.filter(sender_type='BOT').last()
    assert bot_msg is not None
    assert '3,499' in bot_msg.message_text
    assert '6,499' in bot_msg.message_text


def test_deal_quote_zero_tax_and_approval_flow(client, campaign_setup):
    tenant_a = campaign_setup['tenant_a']
    _login_tenant(client, campaign_setup['owner_a'], tenant_a)
    customer = Customer.objects.create(tenant=tenant_a, name='Buyer', phone_number='+919900011223')
    pipeline = Pipeline.objects.create(tenant=tenant_a, name='Sales', is_default=True)
    stage = DealStage.objects.create(pipeline=pipeline, name='New', order=1, probability=20)
    deal = Deal.objects.create(tenant=tenant_a, pipeline=pipeline, stage=stage, contact=customer, title='Website Offer')

    res_create = client.post(
        reverse('api-crm-deal-quotes', args=[deal.id]),
        data=json.dumps({
            'title': 'Business Website Package',
            'valid_until': '2027-01-15',
            'items': [{'description': 'Business Plan', 'unit_price': 6499, 'quantity': 1, 'tax_rate': 0}],
        }),
        content_type='application/json',
    )
    assert res_create.status_code == 201
    created = res_create.json()
    assert Decimal(created['total_amount']) == Decimal('6499.00')
    assert created['grand_total'] == created['total_amount']

    quote_id = created['quote_id']
    res_list = client.get(reverse('api-crm-deal-quotes', args=[deal.id])).json()
    assert res_list['quotes'][0]['grand_total'] == '6499.00'
    assert res_list['quotes'][0]['valid_until'] == '2027-01-15'

    res_approve = client.post(
        reverse('api-crm-quote-status', args=[quote_id]),
        data=json.dumps({'status': 'APPROVED'}),
        content_type='application/json',
    )
    assert res_approve.status_code == 200
    assert Quote.objects.get(id=quote_id).status == QuoteStatus.APPROVED
    deal.refresh_from_db()
    assert deal.amount == Decimal('6499.00')
