from decimal import Decimal
from django.db import models
from imports.models import CertificateBatch
from vendors.models import Vendor


class VendorTransaction(models.Model):
    batch = models.ForeignKey(
        CertificateBatch,
        on_delete=models.CASCADE,
        related_name='transactions',
    )
    vendor = models.ForeignKey(
        Vendor,
        on_delete=models.PROTECT,
        related_name='transactions',
    )
    items = models.CharField(max_length=255, blank=True, default='')
    total_bill_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    toll_vds_tds_not_applicable = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    net_bill_without_toll = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    vat_percentage = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    vat_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    tax_percentage = models.DecimalField(max_digits=7, decimal_places=2, null=True, blank=True)
    tax_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    net_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    exempted_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    other_adjusting = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    net_payment_by_bank = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    budget_code = models.CharField(max_length=100, blank=True, default='')
    section_code = models.CharField(max_length=50, blank=True, default='')
    tds_challan = models.ForeignKey(
        'S3_TDS.TreasuryChallan',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='tds_transactions',
    )
    vds_challan = models.ForeignKey(
        'S3_TDS.TreasuryChallan',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='vds_transactions',
    )
    remarks = models.TextField(blank=True, default='')
    payment_date = models.DateField(null=True, blank=True)
    source_row_number = models.PositiveIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['source_row_number']
        indexes = [
            models.Index(fields=['batch', 'vendor']),
        ]

    def __str__(self):
        return f"Row {self.source_row_number} - {self.vendor.vendor_name}"


class VendorAggregation(models.Model):
    batch = models.ForeignKey(
        CertificateBatch,
        on_delete=models.CASCADE,
        related_name='aggregations',
    )
    vendor = models.ForeignKey(
        Vendor,
        on_delete=models.PROTECT,
        related_name='aggregations',
    )
    transaction_count = models.PositiveIntegerField(default=0)
    total_bill_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_toll_vds_tds_not_applicable = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_net_bill_without_toll = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_vat = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_tax = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_net_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_exempted = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_other_adjusting = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    total_net_payment_by_bank = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0.00'))
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['vendor__vendor_name']
        constraints = [
            models.UniqueConstraint(fields=['batch', 'vendor'], name='unique_vendor_aggregation_per_batch'),
        ]

    def __str__(self):
        return f"{self.batch.batch_reference} - {self.vendor.vendor_name}"
