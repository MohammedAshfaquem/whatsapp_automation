from django.conf import settings
from django.db import models
from django.utils import timezone


class Device(models.Model):
    device_id = models.UUIDField(unique=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    tenant = models.ForeignKey('tenants.Tenant', on_delete=models.CASCADE)
    token = models.TextField()
    token_hash = models.CharField(max_length=64, unique=True)
    session_key = models.CharField(max_length=40)
    updated_at = models.DateTimeField(auto_now=True)


class Delivery(models.Model):
    device = models.ForeignKey(Device, on_delete=models.CASCADE)
    message = models.ForeignKey('chatbot.Message', on_delete=models.CASCADE)
    created_at = models.DateTimeField(default=timezone.now)
    next_attempt_at = models.DateTimeField(default=timezone.now, db_index=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    finished_at = models.DateTimeField(null=True)
    outcome = models.CharField(max_length=24, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['device', 'message'], name='mobile_device_message_once')]
