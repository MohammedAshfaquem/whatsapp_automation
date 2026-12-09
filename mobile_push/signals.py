from django.db.models.signals import post_save
from django.dispatch import receiver
from apps.chatbot.models import Message
from .worker import queue_message


@receiver(post_save, sender=Message, dispatch_uid='mobile_fcm_inbound')
def inbound(sender, instance, created=False, raw=False, **kwargs):
    if created and not raw:
        queue_message(instance)
