import uuid
from decimal import Decimal
from django.db import models
from django.conf import settings
from django.utils import timezone
from vendors.models import Vendor
from imports.models import CertificateBatch
from aggregation.models import VendorAggregation


class CertificateTemplate(models.Model):
    """Foundation model for certificate templates."""
    name = models.CharField(max_length=150)
    code = models.CharField(max_length=50, unique=True)
    description = models.TextField(blank=True, default='')
    version = models.CharField(max_length=20, default='1.0')
    is_active = models.BooleanField(default=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return f"{self.name} (v{self.version})"


class SignatureRecord(models.Model):
    """Foundation model for authorized digital signatures."""
    signatory_name = models.CharField(max_length=150)
    signatory_title = models.CharField(max_length=150)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='signature_records',
    )
    certificate_authority = models.CharField(max_length=255, blank=True, default='')
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.signatory_name} - {self.signatory_title}"


class IssuedCertificate(models.Model):
    """Issued vendor certificate supporting Monthly, Quarterly, and Half-Yearly periods."""
    STATUS_PENDING = 'pending'
    STATUS_ISSUED = 'issued'
    STATUS_REVOKED = 'revoked'
    STATUS_CHOICES = [
        (STATUS_PENDING, 'Pending'),
        (STATUS_ISSUED, 'Issued'),
        (STATUS_REVOKED, 'Revoked'),
    ]

    PERIOD_MONTHLY = 'monthly'
    PERIOD_QUARTERLY = 'quarterly'
    PERIOD_HALF_YEARLY = 'half_yearly'
    PERIOD_ANNUAL = 'annual'
    PERIOD_TYPE_CHOICES = [
        (PERIOD_MONTHLY, 'Monthly'),
        (PERIOD_QUARTERLY, 'Quarterly'),
        (PERIOD_HALF_YEARLY, 'Half-Yearly'),
        (PERIOD_ANNUAL, 'Annual'),
    ]

    certificate_number = models.CharField(max_length=100, unique=True, db_index=True, blank=True)
    verification_id = models.UUIDField(default=uuid.uuid4, unique=True, editable=False, db_index=True)
    batch = models.ForeignKey(
        CertificateBatch,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='issued_certificates',
    )
    vendor_aggregation = models.OneToOneField(
        VendorAggregation,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='issued_certificate',
    )
    vendor = models.ForeignKey(
        Vendor,
        on_delete=models.PROTECT,
        related_name='issued_certificates',
    )
    period_type = models.CharField(max_length=20, choices=PERIOD_TYPE_CHOICES, default=PERIOD_MONTHLY, db_index=True)
    reporting_year = models.PositiveSmallIntegerField(default=2026, db_index=True)
    period_value = models.PositiveSmallIntegerField(default=1)
    period_label = models.CharField(max_length=100, blank=True, default='')
    financial_year = models.CharField(max_length=20, blank=True, default='')

    total_bill_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_vat = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_tax = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_net_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_net_payment_by_bank = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    remarks = models.TextField(blank=True, default='')

    template = models.ForeignKey(
        CertificateTemplate,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    signature = models.ForeignKey(
        SignatureRecord,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_ISSUED)
    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='issued_certificates',
    )
    issued_at = models.DateTimeField(default=timezone.now)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    @staticmethod
    def build_period_label(period_type: str, period_value: int, reporting_year: int) -> str:
        months = [
            'January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December',
        ]
        if period_type == IssuedCertificate.PERIOD_MONTHLY:
            m_name = months[period_value - 1] if 1 <= period_value <= 12 else f"Month {period_value}"
            return f"{m_name} {reporting_year}"
        if period_type == IssuedCertificate.PERIOD_QUARTERLY:
            q_labels = {
                1: 'Q1 (Jan - Mar)',
                2: 'Q2 (Apr - Jun)',
                3: 'Q3 (Jul - Sep)',
                4: 'Q4 (Oct - Dec)',
            }
            return f"{q_labels.get(period_value, f'Q{period_value}')} {reporting_year}"
        if period_type == IssuedCertificate.PERIOD_HALF_YEARLY:
            h_labels = {
                1: 'H1 (Jan - Jun)',
                2: 'H2 (Jul - Dec)',
            }
            return f"{h_labels.get(period_value, f'H{period_value}')} {reporting_year}"
        if period_type == IssuedCertificate.PERIOD_ANNUAL:
            return f"Annual (Jan - Dec) {reporting_year}"
        return f"{reporting_year}"

    def save(self, *args, **kwargs):
        if not self.period_label:
            self.period_label = self.build_period_label(
                self.period_type, self.period_value, self.reporting_year
            )
        if not self.certificate_number:
            code_map = {
                self.PERIOD_MONTHLY: f"M{self.period_value:02d}",
                self.PERIOD_QUARTERLY: f"Q{self.period_value}",
                self.PERIOD_HALF_YEARLY: f"H{self.period_value}",
                self.PERIOD_ANNUAL: 'A',
            }
            tag = code_map.get(self.period_type, 'P')
            prefix = f"CERT-{self.reporting_year}-{tag}"
            existing = IssuedCertificate.objects.filter(certificate_number__startswith=prefix).count()
            self.certificate_number = f"{prefix}-{existing + 1:04d}"
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.certificate_number} - {self.vendor.vendor_name}"
