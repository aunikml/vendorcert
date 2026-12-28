from django.db import models


class Organization(models.Model):
    name = models.CharField(max_length=255, default='Default Organization')
    code = models.CharField(max_length=50, unique=True, default='ORG-001')
    address = models.TextField(blank=True, default='')
    phone = models.CharField(max_length=50, blank=True, default='')
    email = models.EmailField(blank=True, default='')
    tax_id = models.CharField(max_length=100, blank=True, default='')
    logo = models.ImageField(upload_to='organization/logos/', null=True, blank=True)
    primary_color = models.CharField(max_length=20, default='#0F2942')
    default_financial_year_start_month = models.PositiveSmallIntegerField(default=7)
    segregation_of_duties_enabled = models.BooleanField(default=True)
    max_upload_size_mb = models.PositiveIntegerField(default=25)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['id']

    @classmethod
    def get_settings(cls):
        obj = cls.objects.first()
        if not obj:
            obj = cls.objects.create()
        return obj

    def __str__(self):
        return self.name


class Department(models.Model):
    organization = models.ForeignKey(
        Organization,
        on_delete=models.CASCADE,
        related_name='departments',
    )
    name = models.CharField(max_length=150)
    code = models.CharField(max_length=50, unique=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return f"{self.code} - {self.name}"
