from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('tenants', '0015_platformserviceconfig_global_outbound_pause_reason_and_more'),
    ]

    operations = [
        migrations.AddField(
            model_name='usersecurityprofile',
            name='admin_provisioned_client',
            field=models.BooleanField(default=False),
        ),
    ]
