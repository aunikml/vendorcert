from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin, Group
from django.db import models
from django.utils import timezone


class Role(models.Model):
    name = models.CharField(max_length=100, unique=True)
    description = models.TextField(blank=True, default='')
    group = models.OneToOneField(
        Group,
        on_delete=models.CASCADE,
        related_name='role_profile',
        null=True,
        blank=True,
    )
    is_system_role = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']

    def save(self, *args, **kwargs):
        if not self.group_id:
            group, _ = Group.objects.get_or_create(name=self.name)
            self.group = group
        elif self.group.name != self.name:
            self.group.name = self.name
            self.group.save(update_fields=['name'])
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class UserManager(BaseUserManager):
    def create_user(self, username, email, full_name='', password=None, **extra_fields):
        if not username:
            raise ValueError('Username is required')
        if not email:
            raise ValueError('Email is required')
        email = self.normalize_email(email)
        user = self.model(
            username=username.strip(),
            email=email,
            full_name=full_name.strip(),
            **extra_fields,
        )
        user.set_password(password)
        user.save(using=self._db)
        user.sync_role_group()
        return user

    def create_superuser(self, username, email, full_name='Super Administrator', password=None, **extra_fields):
        extra_fields.setdefault('is_staff', True)
        extra_fields.setdefault('is_superuser', True)
        extra_fields.setdefault('is_active', True)
        return self.create_user(username, email, full_name, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    username = models.CharField(max_length=150, unique=True, db_index=True)
    email = models.EmailField(unique=True, db_index=True)
    full_name = models.CharField(max_length=255)
    role = models.ForeignKey(
        Role,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='users',
    )
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    date_joined = models.DateTimeField(default=timezone.now)
    last_login = models.DateTimeField(null=True, blank=True)

    objects = UserManager()

    USERNAME_FIELD = 'username'
    REQUIRED_FIELDS = ['email', 'full_name']

    class Meta:
        ordering = ['username']

    def sync_role_group(self):
        if self.role and self.role.group:
            self.groups.set([self.role.group])
        else:
            self.groups.clear()

    def get_all_permission_codenames(self):
        if self.is_superuser:
            from django.contrib.auth.models import Permission
            return sorted(
                f"{p.content_type.app_label}.{p.codename}"
                for p in Permission.objects.select_related('content_type').all()
            )
        return sorted(self.get_all_permissions())

    def __str__(self):
        return f"{self.full_name} ({self.username})" if self.full_name else self.username
