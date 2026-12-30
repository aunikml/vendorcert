from decimal import Decimal
from django.db import models
from django.conf import settings
from django.utils import timezone
from vendors.models import Vendor


class Schedule3Template(models.Model):
    name = models.CharField(max_length=150, default='Default Schedule 3 Template')
    is_active = models.BooleanField(default=True)

    left_logo = models.ImageField(upload_to='s3_tds/logos/', null=True, blank=True)
    right_logo = models.ImageField(upload_to='s3_tds/logos/', null=True, blank=True)
    signature_seal_image = models.ImageField(upload_to='s3_tds/signatures/', null=True, blank=True)

    header_title = models.CharField(max_length=150, default='Schedule 3')
    header_subtitle = models.CharField(
        max_length=255,
        default='Details of Deduction of Tax at source from other than salaries',
    )
    certificate_title = models.CharField(max_length=150, default='Certificate of Deduction of Tax')
    serial_prefix = models.CharField(max_length=50, default='BIED/TDSC')

    default_section_code = models.CharField(max_length=50, default='U/S - 90')
    default_challan_bank = models.CharField(max_length=150, default='BRAC')
    default_challan_remarks = models.CharField(max_length=255, default='Deposited Duly')

    footer_note = models.TextField(
        default='*if payment is made through any other means as per the specific instructions of the National Board of Revenue, the details of the respective means must be provided'
    )
    certification_text = models.TextField(
        default='Certified that the information given above is correct and complete.'
    )

    signatory_name = models.CharField(max_length=150, default='Md. Masud Perves')
    signatory_designation = models.CharField(max_length=150, default='Deputy Manager, Finance & Accounts')
    withholder_id = models.CharField(max_length=100, default='198063648585')
    signatory_contact = models.CharField(max_length=150, default='02-58812791, 01759325385')
    show_bin_id = models.BooleanField(default=False)

    # Exact logo & signature positioning on A4 (210mm x 297mm, top-left origin)
    use_custom_logo_positions = models.BooleanField(default=False)
    left_logo_x_mm = models.FloatField(default=15.0)
    left_logo_y_mm = models.FloatField(default=10.0)
    left_logo_width_mm = models.FloatField(default=38.0)
    left_logo_height_mm = models.FloatField(default=14.0)

    right_logo_x_mm = models.FloatField(default=165.0)
    right_logo_y_mm = models.FloatField(default=10.0)
    right_logo_width_mm = models.FloatField(default=28.0)
    right_logo_height_mm = models.FloatField(default=16.0)

    signature_x_mm = models.FloatField(default=115.0)
    signature_y_mm = models.FloatField(default=215.0)
    signature_width_mm = models.FloatField(default=42.0)
    signature_height_mm = models.FloatField(default=20.0)

    # VDS (Mushak 6.6) editable defaults
    vds_withholder_name = models.CharField(max_length=255, default='Brac University, BRAC IED')
    vds_withholder_address = models.CharField(max_length=255, default='Kha 224, Pragati Sarani, Merul Badda, Dhaka')
    vds_withholder_bin = models.CharField(max_length=100, default='000697679-0101')

    # Database field mapping for printed certificate slots
    field_mapping = models.JSONField(default=dict, blank=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['id']

    @classmethod
    def get_active(cls):
        obj = cls.objects.filter(is_active=True).first() or cls.objects.first()
        if not obj:
            obj = cls.objects.create()
        return obj

    def __str__(self):
        return self.name


class TreasuryChallan(models.Model):
    vendor = models.ForeignKey(
        Vendor,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='challans',
    )
    challan_number = models.CharField(max_length=100, unique=True, db_index=True)
    challan_date = models.DateField()
    bank_name = models.CharField(max_length=150, default='BRAC')
    challan_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    remarks = models.CharField(max_length=255, blank=True, default='Deposited Duly')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-challan_date', '-id']

    def __str__(self):
        return f"{self.challan_number} ({self.bank_name} - {self.challan_date})"


class S3TDSCertificate(models.Model):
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

    serial_no = models.CharField(max_length=100, unique=True, db_index=True, blank=True)
    certificate_date = models.DateField(default=timezone.localdate)
    vendor = models.ForeignKey(
        Vendor,
        on_delete=models.PROTECT,
        related_name='s3_tds_certificates',
    )
    template = models.ForeignKey(
        Schedule3Template,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='certificates',
    )
    period_type = models.CharField(max_length=20, choices=PERIOD_TYPE_CHOICES, default=PERIOD_MONTHLY)
    reporting_year = models.PositiveSmallIntegerField(default=2026)
    period_value = models.PositiveSmallIntegerField(default=1)
    period_from = models.DateField()
    period_to = models.DateField()
    section_code = models.CharField(max_length=50, default='U/S - 90')

    challan = models.ForeignKey(
        TreasuryChallan,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='s3_tds_certificates',
    )

    total_amount_paid = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_tax_deducted = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    amount_in_words = models.CharField(max_length=255, blank=True, default='')

    signatory_name = models.CharField(max_length=150, default='Md. Masud Perves')
    signatory_designation = models.CharField(max_length=150, default='Deputy Manager, Finance & Accounts')
    withholder_id = models.CharField(max_length=100, blank=True, default='')
    signatory_contact = models.CharField(max_length=150, blank=True, default='')

    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='s3_tds_certificates',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def save(self, *args, **kwargs):
        if not self.template_id:
            self.template = Schedule3Template.get_active()
        if not self.serial_no:
            base_prefix = (self.template.serial_prefix if self.template else 'BIED/TDSC').strip('/')
            prefix = f"{base_prefix}/{self.reporting_year}{self.period_value:02d}"
            existing = S3TDSCertificate.objects.filter(serial_no__startswith=prefix).count()
            self.serial_no = f"{prefix}{existing + 1:04d}"
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.serial_no} - {self.vendor.vendor_name}"
