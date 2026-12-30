import re
from django.db import models


def normalize_vendor_name(name: str) -> str:
    """
    Collapse repeated whitespace and strip leading/trailing spaces.
    Preserves distinct vendor names (does not fuzzy-merge differently named vendors).
    """
    return re.sub(r'\s+', ' ', (name or '').strip())


class Vendor(models.Model):
    STATUS_ACTIVE = 'active'
    STATUS_INACTIVE = 'inactive'
    STATUS_SUSPENDED = 'suspended'
    STATUS_CHOICES = [
        (STATUS_ACTIVE, 'Active'),
        (STATUS_INACTIVE, 'Inactive'),
        (STATUS_SUSPENDED, 'Suspended'),
    ]

    vendor_code = models.CharField(max_length=50, unique=True, db_index=True, blank=True)
    vendor_name = models.CharField(max_length=255, db_index=True)
    normalized_name = models.CharField(max_length=255, unique=True, db_index=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_ACTIVE, db_index=True)
    email = models.EmailField(blank=True, default='')
    phone = models.CharField(max_length=50, blank=True, default='', verbose_name='Mobile')
    tax_id = models.CharField(max_length=100, blank=True, default='', verbose_name='TIN')
    bin_id = models.CharField(max_length=100, blank=True, default='', verbose_name='BIN ID')
    address = models.TextField(blank=True, default='')
    account_number = models.CharField(max_length=100, blank=True, default='')
    bank_name = models.CharField(max_length=150, blank=True, default='')
    branch_name = models.CharField(max_length=150, blank=True, default='')
    routing_number = models.CharField(max_length=100, blank=True, default='')
    account_name = models.CharField(max_length=255, blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['vendor_name']

    def save(self, *args, **kwargs):
        self.vendor_name = normalize_vendor_name(self.vendor_name)
        self.normalized_name = self.vendor_name
        acct = (self.account_number or '').strip()
        if acct and (not self.vendor_code or self.vendor_code.startswith('VND-')):
            if not Vendor.objects.filter(vendor_code=acct).exclude(pk=self.pk).exists():
                self.vendor_code = acct
        if not self.vendor_code:
            last_id = Vendor.objects.order_by('-id').values_list('id', flat=True).first() or 0
            self.vendor_code = f"VND-{last_id + 1:05d}"
        super().save(*args, **kwargs)

    @classmethod
    def get_or_create_by_name(cls, raw_name: str):
        clean_name = normalize_vendor_name(raw_name)
        vendor = cls.objects.filter(normalized_name=clean_name).first()
        if vendor:
            return vendor, False
        return cls.objects.create(vendor_name=clean_name, normalized_name=clean_name), True

    def __str__(self):
        return f"{self.vendor_code} - {self.vendor_name}"
