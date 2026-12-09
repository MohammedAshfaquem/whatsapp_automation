"""Small tenant-scoped invalidation events; no message content is broadcast."""
from django.db import transaction,IntegrityError
from django.db.models.signals import post_save,post_delete
from django.dispatch import receiver
from .models import Message,Conversation,Customer,ChatPreference,MessageStar,MessageReaction,InboxEvent


def emit_inbox_event(tenant_id,kind='changed'):
    if tenant_id:
        def publish():
            from apps.tenants.models import Tenant
            if Tenant.objects.filter(pk=tenant_id).exists():
                try:
                    with transaction.atomic():InboxEvent.objects.create(tenant_id=tenant_id,kind=kind)
                except IntegrityError:
                    pass  # A workspace can be deleted while an invalidation commits.
        transaction.on_commit(publish)


@receiver(post_save,sender=Message)
@receiver(post_save,sender=Conversation)
@receiver(post_save,sender=Customer)
def chat_changed(sender,instance,**kwargs):
    tenant_id=instance.conversation.tenant_id if sender is Message else instance.tenant_id
    emit_inbox_event(tenant_id)
    if sender is Message and kwargs.get('created') and not kwargs.get('raw'):
        from apps.tenants.push import queue_message
        queue_message(instance)


@receiver(post_save,sender=ChatPreference)
@receiver(post_delete,sender=ChatPreference)
@receiver(post_save,sender=MessageStar)
@receiver(post_delete,sender=MessageStar)
@receiver(post_save,sender=MessageReaction)
def personal_changed(sender,instance,**kwargs):
    conversation=instance.conversation if sender is ChatPreference else instance.message.conversation
    emit_inbox_event(conversation.tenant_id)


def register_delivery_events():
    from apps.whatsapp.models import WhatsAppDelivery
    post_save.connect(lambda sender,instance,**kw:emit_inbox_event(instance.tenant_id,'delivery'),
        sender=WhatsAppDelivery,weak=False,dispatch_uid='inbox_delivery_events')
