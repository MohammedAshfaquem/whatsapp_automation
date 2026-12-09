from django.apps import AppConfig


class MobilePushConfig(AppConfig):
    name = 'mobile_push'
    default_auto_field = 'django.db.models.BigAutoField'

    def ready(self):
        from . import signals  # noqa: F401
