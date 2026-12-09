"""WhatsApp-style inbox actions, always scoped to the authenticated workspace."""
import asyncio,json,re,secrets,time
from datetime import timedelta
from django.db import transaction
from django.http import JsonResponse,StreamingHttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.http import require_GET,require_POST
from apps.chatbot.models import Conversation,Message,ChatPreference,MessageStar,MessageReaction,InboxEvent
from apps.whatsapp.models import WhatsAppDelivery
from apps.whatsapp.delivery import dispatch
from .spa_api import api_login_required,_parse_body
from .capabilities import can_perform_action

EMOJIS={'👍','❤️','😂','😮','😢','🙏','🎉','🔥','✅',''}


def allowed(request,action='view'):
    tenant=getattr(request,'tenant',None)
    permitted,reason=can_perform_action(request.user,tenant,'inbox',action)
    return tenant,None if permitted and tenant else JsonResponse({'error':'Permission denied','reason':reason},status=403)


def provider_id(message):
    if message.external_message_id:return message.external_message_id
    from django.db.models import Q
    delivery=WhatsAppDelivery.objects.filter(tenant_id=message.conversation.tenant_id).filter(
        Q(dedup_key=f'staff:{message.pk}')|Q(payload__outbound_message_id=message.pk)|
        Q(payload__message_id=message.pk)).exclude(provider_message_id='').order_by('-pk').first()
    return delivery.provider_message_id if delivery else ''


def find_provider_message(tenant_id,external_id,phone=None):
    messages=Message.objects.filter(conversation__tenant_id=tenant_id)
    if phone:messages=messages.filter(conversation__customer__phone_number=phone)
    direct=messages.filter(external_message_id=external_id).first()
    if direct:return direct
    deliveries=WhatsAppDelivery.objects.filter(tenant_id=tenant_id,provider_message_id=external_id)
    if phone:deliveries=deliveries.filter(recipient_phone=phone)
    delivery=deliveries.first()
    if not delivery:return None
    pk=delivery.payload.get('outbound_message_id') or delivery.payload.get('message_id')
    if not pk and delivery.dedup_key.startswith('staff:'):
        pk=delivery.dedup_key.split(':',1)[1]
    return messages.filter(pk=pk).first() if str(pk or '').isdigit() else None


def quote_target(conversation,value):
    if value in (None,''):return None,''
    if not str(value).isdigit():raise ValueError('Choose a valid message to reply to.')
    message=Message.objects.filter(pk=value,conversation=conversation).first()
    if not message:raise ValueError('The quoted message does not belong to this chat.')
    external=provider_id(message)
    if conversation.channel=='WHATSAPP' and not external:raise ValueError('This message has not been accepted by WhatsApp yet.')
    return message,external


@api_login_required
@require_POST
def chat_preference_api(request,conversation_id):
    tenant,error=allowed(request)
    if error is not None:return error
    conversation=get_object_or_404(Conversation,pk=conversation_id,tenant=tenant)
    data=_parse_body(request)
    keys={'pinned','archived','muted'}
    if not isinstance(data,dict) or not data or set(data)-keys or any(type(v)is not bool for v in data.values()):
        return JsonResponse({'error':'Use boolean pin, archive and mute preferences.'},status=400)
    with transaction.atomic():
        pref,_=ChatPreference.objects.select_for_update().get_or_create(user=request.user,conversation=conversation)
        for key,value in data.items():setattr(pref,key,value)
        pref.save()
    return JsonResponse({key:getattr(pref,key) for key in keys})


@api_login_required
@require_POST
def stars_api(request):
    tenant,error=allowed(request)
    if error is not None:return error
    data=_parse_body(request)
    if not isinstance(data,dict):return JsonResponse({'error':'Invalid star request.'},status=400)
    ids=data.get('message_ids');starred=data.get('starred')
    if not isinstance(ids,list) or not 1<=len(ids)<=100 or any(type(i)is not int for i in ids) or type(starred)is not bool:
        return JsonResponse({'error':'Select up to 100 messages and a star preference.'},status=400)
    messages=list(Message.objects.filter(pk__in=ids,conversation__tenant=tenant))
    if len(messages)!=len(set(ids)):return JsonResponse({'error':'Message not found.'},status=404)
    with transaction.atomic():
        if starred:
            for message in messages:MessageStar.objects.get_or_create(user=request.user,message=message)
        else:MessageStar.objects.filter(user=request.user,message__in=messages).delete()
    return JsonResponse({'starred':starred,'message_ids':ids})


@api_login_required
@require_POST
@transaction.atomic
def reaction_api(request,message_id):
    tenant,error=allowed(request,'send_message')
    if error is not None:return error
    message=get_object_or_404(Message.objects.select_related('conversation__customer'),pk=message_id,conversation__tenant=tenant)
    from apps.chatbot.models import Customer
    Customer.objects.select_for_update().get(pk=message.conversation.customer_id)
    conversation=Conversation.objects.select_for_update().get(pk=message.conversation_id)
    if conversation.status!='HUMAN_HANDOVER' or conversation.assigned_staff_id not in (None,request.user.pk):
        return JsonResponse({'error':'Take over this chat in Human mode before reacting.'},status=409)
    data=_parse_body(request)
    if not isinstance(data,dict):return JsonResponse({'error':'Invalid reaction request.'},status=400)
    emoji=data.get('emoji')
    if not isinstance(emoji,str) or emoji not in EMOJIS:return JsonResponse({'error':'Choose an available reaction.'},status=400)
    external=provider_id(message)
    if not external or message.created_at<timezone.now()-timedelta(days=30):
        return JsonResponse({'error':'Reactions need a WhatsApp message from the last 30 days.'},status=400)
    nonce=data.get('request_id')
    if not isinstance(nonce,str) or not re.fullmatch(r'[a-zA-Z0-9-]{16,80}',nonce):
        return JsonResponse({'error':'A valid reaction request ID is required.'},status=400)
    delivery,created=WhatsAppDelivery.objects.get_or_create(tenant=tenant,dedup_key=f'reaction:{tenant.pk}:{request.user.pk}:{nonce}',
        defaults={'recipient_phone':conversation.customer.phone_number,'payload':{'sender_type':'HUMAN',
            'conversation_id':conversation.pk,'reaction':{'message_id':external,'emoji':emoji},'reaction_target_id':message.pk}})
    if delivery.payload.get('reaction_target_id')!=message.pk or delivery.payload.get('reaction',{}).get('emoji')!=emoji:
        return JsonResponse({'error':'Request ID was already used for another reaction.'},status=409)
    if created:transaction.on_commit(lambda:dispatch(delivery.pk))
    return JsonResponse({'delivery_id':delivery.pk,'status':delivery.status},status=201 if created else 200)


@api_login_required
@require_GET
def media_gallery_api(request,conversation_id):
    tenant,error=allowed(request)
    if error is not None:return error
    conversation=get_object_or_404(Conversation,pk=conversation_id,tenant=tenant)
    kind=request.GET.get('kind','all');before=request.GET.get('before')
    if kind not in ('all','image','video','audio','document','sticker','starred') or (before and not before.isdigit()):
        return JsonResponse({'error':'Invalid gallery filter.'},status=400)
    query=Message.objects.filter(conversation=conversation)
    query=query.filter(stars__user=request.user) if kind=='starred' else query.exclude(media_key='')
    if kind not in ('all','starred'):query=query.filter(media_type=kind)
    if before:query=query.filter(pk__lt=int(before))
    found=list(query.order_by('-pk')[:61]);items=found[:60]
    return JsonResponse({'results':[{'id':m.pk,'text':m.message_text,'media_type':m.media_type,'media_name':m.media_name,
        'media_url':f'/api/inbox/media/{m.pk}/' if m.media_key else '', 'timestamp':timezone.localtime(m.created_at).isoformat()} for m in items],
        'next_before':items[-1].pk if len(found)>60 else None})


@api_login_required
@require_GET
def inbox_events_api(request):
    tenant,error=allowed(request)
    if error is not None:return error
    raw=request.headers.get('Last-Event-ID','0')
    cursor=int(raw) if raw.isdigit() else 0
    async def events():
        nonlocal cursor
        latest=await InboxEvent.objects.filter(tenant=tenant).order_by('-pk').values_list('pk',flat=True).afirst()
        cursor=max(cursor,latest or 0)
        yield f'id: {cursor}\nevent: ready\ndata: {{"ready":true}}\nretry: 1000\n\n'
        started=time.monotonic();heartbeat=started
        while time.monotonic()-started<25:
            await asyncio.sleep(.8)
            rows=[row async for row in InboxEvent.objects.filter(tenant=tenant,pk__gt=cursor).order_by('pk').values('id','kind')[:100]]
            if rows:
                cursor=rows[-1]['id']
                yield f'id: {cursor}\nevent: inbox.changed\ndata: {json.dumps({"changed":True})}\n\n'
            if time.monotonic()-heartbeat>5:
                heartbeat=time.monotonic();yield ': keep-alive\n\n'
    response=StreamingHttpResponse(events(),content_type='text/event-stream')
    response['Cache-Control']='no-cache, no-store';response['X-Accel-Buffering']='no'
    return response
