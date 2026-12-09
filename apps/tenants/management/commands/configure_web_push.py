"""Generate persistent VAPID keys without printing private material."""
import base64
from pathlib import Path
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import serialization
from django.core.management.base import BaseCommand, CommandError
from dotenv import dotenv_values, set_key


class Command(BaseCommand):
    help = 'Generate Web Push keys in an existing environment file; never overwrites existing keys.'

    def add_arguments(self, parser):
        parser.add_argument('--env-file', required=True)
        parser.add_argument('--subject', required=True, help='Contact URI, e.g. mailto:admin@example.com')

    def handle(self, *args, **options):
        path = Path(options['env_file'])
        if not path.is_file():
            raise CommandError('Select an existing environment file.')
        subject = options['subject']
        if not subject.startswith(('mailto:', 'https://')):
            raise CommandError('Subject must be a mailto: or HTTPS contact URI.')
        values = dotenv_values(path)
        if values.get('WEB_PUSH_PRIVATE_KEY') or values.get('WEB_PUSH_PUBLIC_KEY'):
            if not all(values.get(key) for key in ('WEB_PUSH_PRIVATE_KEY', 'WEB_PUSH_PUBLIC_KEY', 'WEB_PUSH_SUBJECT')):
                raise CommandError('Incomplete existing Web Push configuration; inspect it before continuing.')
            self.stdout.write('Existing Web Push keys preserved.')
            return
        private = ec.generate_private_key(ec.SECP256R1())
        public = private.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        der = private.private_bytes(serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
        for key, value in {
            'WEB_PUSH_PUBLIC_KEY': base64.urlsafe_b64encode(public).rstrip(b'=').decode(),
            'WEB_PUSH_PRIVATE_KEY': base64.urlsafe_b64encode(der).rstrip(b'=').decode(),
            'WEB_PUSH_SUBJECT': subject,
        }.items():
            set_key(str(path), key, value)
        self.stdout.write('Web Push keys saved. Restart web, events and retry services to load them.')
