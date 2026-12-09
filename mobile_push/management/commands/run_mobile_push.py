import signal
from threading import Event
from django.core.management.base import BaseCommand
from django.db import close_old_connections
from mobile_push.worker import process_mobile_push


class Command(BaseCommand):
    help = 'Run the isolated native FCM durable queue; does not run WhatsApp or PWA tasks.'

    def add_arguments(self, parser):
        parser.add_argument('--once', action='store_true')

    def handle(self, *args, **options):
        stop = Event()
        for sig in (signal.SIGINT, signal.SIGTERM):
            signal.signal(sig, lambda *_: stop.set())
        while not stop.is_set():
            try:
                close_old_connections()
                process_mobile_push(limit=10, budget_seconds=15)
            except Exception:
                # Do not log provider exceptions, tokens, cookies or message bodies.
                self.stderr.write('Native FCM queue cycle failed; will retry.')
            finally:
                close_old_connections()
            if options['once']:
                break
            stop.wait(5)
