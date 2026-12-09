from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('chatbot','0014_message_audio_transcript')]
    operations = [migrations.AddField(model_name='customer',name='ai_voice_enabled',
        field=models.BooleanField(null=True,blank=True,default=None,
            help_text='AI voice for this contact: enabled, disabled, or workspace default.'))]
