"""Server-only Firebase initialization with an explicit, reviewed target project."""
from django.conf import settings
from django.core.exceptions import ImproperlyConfigured

PROJECT_ID = 'neoriz-whatsapp-automation'


def configured():
    return (getattr(settings, 'MOBILE_FCM_ENABLED', False) and
        getattr(settings, 'MOBILE_FCM_PROJECT_ID', '') == PROJECT_ID)


def get_app():
    if not configured():
        raise ImproperlyConfigured('Native FCM requires the approved project and explicit enablement.')
    import firebase_admin
    try:
        app = firebase_admin.get_app('mobile-inbox')
    except ValueError:
        app = firebase_admin.initialize_app(options={'projectId': PROJECT_ID, 'httpTimeout': 10}, name='mobile-inbox')
    if app.project_id != PROJECT_ID:
        raise ImproperlyConfigured('Native FCM project mismatch.')
    return app
