from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('chatbot', '0013_inbound_media_lease')]
    operations = [migrations.AddField(model_name='message', name='audio_transcript',
                                    field=models.TextField(blank=True, default='', db_default=''))]
