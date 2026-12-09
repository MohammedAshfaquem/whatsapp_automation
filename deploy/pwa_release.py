"""Deploy a narrowly scoped PWA archive on the existing Lightsail host."""
import argparse
import os
from datetime import datetime, timezone
from pathlib import Path
import subprocess
import tarfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive')
    parser.add_argument('--root', default='/opt/wapp')
    args = parser.parse_args()
    root = Path(args.root).resolve()
    archive = Path(args.archive).resolve()
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    directory = root / '.backups'
    directory.mkdir(exist_ok=True)
    compose = ['docker', 'compose', '--env-file', str(root / '.env.lightsail'), '-f', str(root / 'docker-compose.lightsail.yml')]

    def run(*command, **kwargs):
        return subprocess.run(command, cwd=root, check=True, **kwargs)

    run(*compose, 'config', '--quiet')
    with tarfile.open(archive) as release:
        members = release.getmembers()
        if any(not member.isfile() or not (root / member.name).resolve().is_relative_to(root) for member in members):
            raise RuntimeError('Archive contains unsafe paths or non-file entries.')
        source_backup = directory / f'pwa-source-{stamp}.tar.gz'
        with tarfile.open(source_backup, 'w:gz') as backup:
            for member in members:
                existing = root / member.name
                if existing.is_file():
                    backup.add(existing, arcname=member.name)
        # Protect the database before the additive migration.
        db_backup = directory / f'pwa-db-{stamp}.dump'
        with db_backup.open('xb') as output:
            run(*compose, 'exec', '-T', 'db', 'pg_dump', '-U', 'wapp', '-d', 'wapp', '-Fc', stdout=output)
        run(*compose, 'exec', '-T', 'db', 'pg_restore', '--list', stdin=db_backup.open('rb'), stdout=subprocess.DEVNULL)
        previous = f'wapp-app:pwa-before-{stamp}'
        run('docker', 'tag', 'wapp-app:local', previous)
        try:
            release.extractall(root, filter='data')
            run(*compose, 'build', 'web')
            run(*compose, 'run', '--rm', '--no-deps', '--user', f'{os.getuid()}:{os.getgid()}', '-v', f'{root}:/pwa-config',
                'web', 'python', 'manage.py', 'configure_web_push', '--env-file', '/pwa-config/.env.lightsail',
                '--subject', 'https://wapp.neorizsolutions.com')
            run(*compose, 'run', '--rm', '--no-deps', 'web', 'python', 'manage.py', 'check', '--deploy', '--fail-level', 'ERROR')
            run(*compose, 'run', '--rm', '--no-deps', 'web', 'python', 'manage.py', 'migrate', '--noinput')
            run(*compose, 'up', '-d', '--no-deps', '--wait', '--wait-timeout', '240', 'web', 'retry', 'events')
        except BaseException:
            with tarfile.open(source_backup) as backup:
                backup.extractall(root, filter='data')
            run('docker', 'tag', previous, 'wapp-app:local')
            run(*compose, 'up', '-d', '--no-deps', '--wait', '--wait-timeout', '240', 'web', 'retry', 'events')
            raise
    print(f'PWA release deployed. Source/database backups: {stamp}', flush=True)


if __name__ == '__main__':
    main()
