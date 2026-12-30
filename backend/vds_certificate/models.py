from decimal import Decimal
from django.db import models
from django.conf import settings
from django.utils import timezone
from vendors.models import Vendor
from S3_TDS.models import TreasuryChallan


class VdsTemplate(models.Model):
    name = models.CharField(max_length=150, default='Default Mushak 6.6 VDS Template')
    is_active = models.BooleanField(default=True)

    center_logo = models.ImageField(upload_to='vds_certificate/logos/', null=True, blank=True)
    signature_seal_image = models.ImageField(upload_to='vds_certificate/signatures/', null=True, blank=True)
    footer_logo = models.ImageField(upload_to='vds_certificate/logos/', null=True, blank=True)

    use_custom_logo_positions = models.BooleanField(default=False)
    center_logo_x_mm = models.FloatField(default=95.0)
    center_logo_y_mm = models.FloatField(default=10.0)
    center_logo_width_mm = models.FloatField(default=18.0)
    center_logo_height_mm = models.FloatField(default=18.0)

    signature_x_mm = models.FloatField(default=75.0)
    signature_y_mm = models.FloatField(default=215.0)
    signature_width_mm = models.FloatField(default=42.0)
    signature_height_mm = models.FloatField(default=18.0)

    footer_logo_x_mm = models.FloatField(default=75.0)
    footer_logo_y_mm = models.FloatField(default=245.0)
    footer_logo_width_mm = models.FloatField(default=38.0)
    footer_logo_height_mm = models.FloatField(default=12.0)

    form_code = models.CharField(max_length=50, default='মূসক -৬.৬')
    govt_header = models.CharField(max_length=150, default='গণপ্রজাতন্ত্রী বাংলাদেশ সরকার')
    nbr_header = models.CharField(max_length=150, default='জাতীয় রাজস্ব বোর্ড')
    certificate_title = models.CharField(max_length=150, default='উৎসে কর কর্তন সনদপত্র')
    rule_subtitle = models.CharField(max_length=255, default='[বিধি ৪০ এর উপ-বিধি (১) এর দফা (চ) দ্রষ্টব্য]')

    withholder_name = models.CharField(max_length=255, default='Brac University, BRAC IED')
    withholder_address = models.CharField(max_length=255, default='Kha 224, Pragati Sarani, Merul Badda, Dhaka')
    withholder_bin = models.CharField(max_length=100, default='000697679-0101')
    serial_prefix = models.CharField(max_length=50, default='BIED/VDSC')

    certification_body = models.TextField(
        default=(
            'এই মর্মে প্রত্যয়ন করা যাইতেছে যে, আইনের ধারা ৪৯ অনুযায়ী উৎসে কর কর্তনযোগ্য সরবরাহ হইতে প্রযোজ্য মূল্য সংযোজন কর বাবদ উৎসে কর কর্তন করা হইল । '
            'কর্তনকৃত মূল্য সংযোজন করের অর্থ বুক ট্রান্সফার/ট্রেজারি চালান/দাখিলপত্রে বৃদ্ধিকারী সমন্বয়ের মাধ্যমে সরকারী কোষাগারে প্রদান করা হইয়াছে । '
            'কপি এতদসংগে সংযুক্ত করা হইল (প্রযোজ্য ক্ষেত্রে) ।'
        )
    )
    footnote_text = models.CharField(max_length=255, default='১* মূল্য ও সম্পূরক শুল্ক (যদি থাকে) সহ মূল্য')

    signatory_name = models.CharField(max_length=150, default='Md Masud Perves')
    signatory_designation = models.CharField(max_length=150, default='Deputy Manager, Finance and Accounts')

    # Database field mapping for printed Mushak 6.6 slots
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


class VdsCertificate(models.Model):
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

    certificate_no = models.CharField(max_length=100, unique=True, db_index=True, blank=True)
    issue_date = models.DateField(default=timezone.localdate)
    vendor = models.ForeignKey(
        Vendor,
        on_delete=models.PROTECT,
        related_name='vds_certificates',
    )
    template = models.ForeignKey(
        VdsTemplate,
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

    challan = models.ForeignKey(
        TreasuryChallan,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='vds_certificates',
    )

    total_supply_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_vat_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_vds_deducted = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))

    withholder_name = models.CharField(max_length=255, default='Brac University, BRAC IED')
    withholder_address = models.CharField(max_length=255, default='Kha 224, Pragati Sarani, Merul Badda, Dhaka')
    withholder_bin = models.CharField(max_length=100, default='000697679-0101')

    signatory_name = models.CharField(max_length=150, default='Md Masud Perves')
    signatory_designation = models.CharField(max_length=150, default='Deputy Manager, Finance and Accounts')

    issued_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='vds_certificates',
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def save(self, *args, **kwargs):
        if not self.template_id:
            self.template = VdsTemplate.get_active()
        if not self.certificate_no:
            base_prefix = (self.template.serial_prefix if self.template else 'BIED/VDSC').strip('/')
            prefix = f"{base_prefix}/{self.reporting_year}/{self.period_value:02d}"
            existing = VdsCertificate.objects.filter(certificate_no__startswith=prefix).count()
            self.certificate_no = f"{prefix}-{existing + 1:03d}"
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.certificate_no} - {self.vendor.vendor_name}"
