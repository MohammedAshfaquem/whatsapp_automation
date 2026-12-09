from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('whatsapp','0010_whatsappconfig_whatsapp_unique_phone_number_id_and_more')]
    operations = [
        migrations.AddField(model_name='whatsappconfig',name='voice_mode_enabled',
            field=models.BooleanField(default=False,db_default=False,help_text='Send new automated bot replies as AI audio only. Staff messages are unchanged.')),
        migrations.AddField(model_name='whatsappdelivery',name='voice_attempts',
            field=models.PositiveSmallIntegerField(default=0,db_default=0)),
        migrations.AddField(model_name='whatsappdelivery',name='voice_started_at',
            field=models.DateTimeField(null=True,blank=True)),
    ]
