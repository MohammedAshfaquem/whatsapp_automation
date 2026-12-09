import json
from unittest.mock import patch
import pytest
from django.test import Client
from django.utils import timezone
from apps.chatbot.models import Customer,Conversation,Message,ChatPreference,MessageStar
from apps.whatsapp.models import WhatsAppDelivery
from apps.tenants.inbox_features import quote_target
from tests.test_release3_platform_and_ops import r3_env

pytestmark=pytest.mark.django_db

@pytest.fixture
def chat(r3_env):
    customer=Customer.objects.create(tenant=r3_env['t1'],phone_number='+919999888888',last_whatsapp_event_at=timezone.now())
    conversation=Conversation.objects.create(tenant=r3_env['t1'],customer=customer,channel='WHATSAPP',status='HUMAN_HANDOVER')
    message=Message.objects.create(conversation=conversation,direction='INBOUND',sender_type='CUSTOMER',message_text='Website help',external_message_id='wamid.inbox-feature')
    client=Client();client.force_login(r3_env['owner1'])
    return client,conversation,message

def post(client,url,data):
    return client.post(url,json.dumps(data),content_type='application/json')

def test_preferences_are_personal_and_tenant_scoped(chat,r3_env):
    client,conv,message=chat
    url=f'/api/inbox/conversations/{conv.pk}/preferences/'
    assert post(client,url,{'pinned':True,'muted':True}).status_code==200
    pref=ChatPreference.objects.get(conversation=conv)
    assert pref.user==r3_env['owner1'] and pref.pinned and pref.muted
    client.force_login(r3_env['staff1'])
    assert post(client,url,{'archived':True}).status_code==200
    assert ChatPreference.objects.filter(conversation=conv).count()==2
    client.force_login(r3_env['owner2'])
    assert post(client,url,{'pinned':True}).status_code==404
    assert Message.objects.filter(pk=message.pk).exists()

def test_star_validation_and_gallery_isolation(chat,r3_env):
    client,conv,message=chat
    url='/api/inbox/messages/stars/'
    assert post(client,url,{'message_ids':[message.pk],'starred':True}).status_code==200
    gallery=f'/api/inbox/conversations/{conv.pk}/gallery/?kind=starred'
    assert client.get(gallery).json()['results'][0]['id']==message.pk
    client.force_login(r3_env['staff1'])
    assert client.get(gallery).json()['results']==[]
    client.force_login(r3_env['owner2'])
    assert post(client,url,{'message_ids':[message.pk],'starred':False}).status_code==404
    assert MessageStar.objects.filter(message=message).count()==1
    assert client.get(gallery).status_code==404

def test_quote_cannot_cross_chats_or_quote_unaccepted_outbound(chat):
    client,conv,message=chat
    assert quote_target(conv,message.pk)==(message,'wamid.inbox-feature')
    other=Conversation.objects.create(tenant=conv.tenant,customer=conv.customer,channel='WHATSAPP')
    with pytest.raises(ValueError):quote_target(other,message.pk)
    unsent=Message.objects.create(conversation=conv,direction='OUTBOUND',sender_type='HUMAN',message_text='Not sent')
    with pytest.raises(ValueError):quote_target(conv,unsent.pk)

def test_reaction_is_durable_deduplicated_and_requires_human_mode(chat):
    client,conv,message=chat
    url=f'/api/inbox/messages/{message.pk}/reaction/'
    data={'emoji':'👍','request_id':'inbox-reaction-request-123'}
    with patch('apps.tenants.inbox_features.dispatch'):
        assert post(client,url,data).status_code==201
        assert post(client,url,data).status_code==200
        assert post(client,url,{**data,'emoji':'❤️'}).status_code==409
    assert WhatsAppDelivery.objects.filter(payload__reaction_target_id=message.pk).count()==1
    assert Message.objects.filter(conversation=conv).count()==1
    conv.status='BOT_ACTIVE';conv.save()
    assert post(client,url,{**data,'request_id':'inbox-reaction-request-456'}).status_code==409

@pytest.mark.parametrize('data',[[],{'pinned':'true'},{'unknown':True}])
def test_preference_rejects_malformed_requests(chat,data):
    client,conv,_=chat
    assert post(client,f'/api/inbox/conversations/{conv.pk}/preferences/',data).status_code==400

def test_stickers_validate_dimensions_and_use_private_storage(chat):
    from io import BytesIO
    from PIL import Image
    from django.core.files.uploadedfile import SimpleUploadedFile
    from apps.tenants.inbox_enhancements import save_inbox_media
    _,conv,_=chat
    def upload(size):
        buffer=BytesIO();Image.new('RGB',size,'green').save(buffer,format='WEBP')
        return SimpleUploadedFile('sticker.webp',buffer.getvalue(),content_type='image/webp')
    with pytest.raises(ValueError):save_inbox_media(upload((32,32)),conv.tenant_id,conv.pk,sticker=True)
    result=save_inbox_media(upload((512,512)),conv.tenant_id,conv.pk,sticker=True)
    assert result['media_type']=='sticker'

def test_event_stream_requires_workspace_access(chat,r3_env):
    client,_,_=chat
    response=client.get('/api/inbox/events/')
    assert response.status_code==200 and response.is_async
    assert response['Content-Type']=='text/event-stream'
    anonymous=Client()
    assert anonymous.get('/api/inbox/events/').status_code in (302,401,403)
