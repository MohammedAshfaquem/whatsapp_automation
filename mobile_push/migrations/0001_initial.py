from django.conf import settings
from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone


class Migration(migrations.Migration):
    initial = True
    dependencies = [migrations.swappable_dependency(settings.AUTH_USER_MODEL),
        ('tenants', '0016_web_push_notifications'), ('chatbot', '0016_inbox_messaging_features')]
    operations = [
        migrations.CreateModel(name='Device', fields=[
            ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
            ('device_id', models.UUIDField(unique=True)), ('token', models.TextField()),
            ('token_hash', models.CharField(max_length=64, unique=True)),
            ('session_key', models.CharField(max_length=40)), ('updated_at', models.DateTimeField(auto_now=True)),
            ('tenant', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='tenants.tenant')),
            ('user', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to=settings.AUTH_USER_MODEL)),
        ]),
        migrations.CreateModel(name='Delivery', fields=[
            ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
            ('created_at', models.DateTimeField(default=django.utils.timezone.now)),
            ('next_attempt_at', models.DateTimeField(default=django.utils.timezone.now, db_index=True)),
            ('attempts', models.PositiveSmallIntegerField(default=0)), ('finished_at', models.DateTimeField(null=True)),
            ('outcome', models.CharField(max_length=24, blank=True)),
            ('device', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='mobile_push.device')),
            ('message', models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, to='chatbot.message')),
        ], options={'constraints': [models.UniqueConstraint(fields=('device', 'message'), name='mobile_device_message_once')]}),
    ]
