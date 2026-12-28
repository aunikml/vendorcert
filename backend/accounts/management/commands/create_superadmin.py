import os
import getpass
from django.core.management.base import BaseCommand, CommandError
from accounts.models import User, Role
from audit.services import log_audit_event


class Command(BaseCommand):
    help = 'Create the initial Super Administrator account securely.'

    def add_arguments(self, parser):
        parser.add_argument('--username', type=str, default=os.environ.get('SUPERADMIN_USERNAME', ''))
        parser.add_argument('--email', type=str, default=os.environ.get('SUPERADMIN_EMAIL', ''))
        parser.add_argument('--full-name', type=str, default=os.environ.get('SUPERADMIN_FULL_NAME', 'System Super Administrator'))
        parser.add_argument('--no-input', action='store_true', help='Read password from SUPERADMIN_PASSWORD env var.')

    def handle(self, *args, **options):
        username = options['username'].strip()
        email = options['email'].strip()
        full_name = options['full_name'].strip()

        if not username:
            username = input('Username: ').strip()
        if not email:
            email = input('Email: ').strip()

        if not username or not email:
            raise CommandError('Username and email are required.')

        if options['no_input']:
            password = os.environ.get('SUPERADMIN_PASSWORD', '')
            if not password:
                raise CommandError('SUPERADMIN_PASSWORD environment variable is required with --no-input.')
        else:
            password = getpass.getpass('Password: ')
            confirm = getpass.getpass('Password (again): ')
            if password != confirm:
                raise CommandError('Passwords do not match.')
            if len(password) < 8:
                raise CommandError('Password must be at least 8 characters.')

        superadmin_role = Role.objects.filter(name='Super Administrator').first()
        user, created = User.objects.get_or_create(
            username=username,
            defaults={
                'email': email,
                'full_name': full_name,
                'role': superadmin_role,
                'is_staff': True,
                'is_superuser': True,
                'is_active': True,
            },
        )
        if not created:
            user.email = email
            user.full_name = full_name
            user.role = superadmin_role
            user.is_staff = True
            user.is_superuser = True
            user.is_active = True
        user.set_password(password)
        user.save()
        user.sync_role_group()

        log_audit_event(
            user=user,
            action='create_superadmin',
            module='accounts',
            object_type='User',
            object_id=user.id,
            description=f"Initialized Super Administrator '{user.username}'.",
        )
        self.stdout.write(self.style.SUCCESS(f"Super Administrator '{user.username}' is ready."))
