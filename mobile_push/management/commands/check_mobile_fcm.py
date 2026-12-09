"""Validate ADC and project without sending any notifications."""
from django.core.management.base import BaseCommand, CommandError
from mobile_push.firebase import get_app, PROJECT_ID

class Command(BaseCommand):
    help = 'Verify server-only Firebase credentials/project, without sending a message.'

    def handle(self, *args, **options):
        from google.auth.transport.requests import Request
        try:
            app = get_app()
            credential = app.credential.get_credential()
            credential.refresh(Request())
        except Exception:
            # Never expose tokens, credential contents or provider exception text.
            raise CommandError('Native FCM credential/project check failed. Inspect protected server configuration.') from None
        self.stdout.write(f'ADC authenticated for target {PROJECT_ID}; no notification was sent. IAM send permission still requires a dry-run/device test.')
