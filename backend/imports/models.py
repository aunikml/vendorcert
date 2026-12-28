from django.db import models
from django.conf import settings


class CertificateBatch(models.Model):
    STATUS_DRAFT = 'Draft'
    STATUS_UPLOADED = 'Uploaded'
    STATUS_VALIDATING = 'Validating'
    STATUS_VALIDATION_FAILED = 'Validation Failed'
    STATUS_READY_FOR_REVIEW = 'Ready for Review'
    STATUS_APPROVED = 'Approved'
    STATUS_PROCESSING = 'Processing'
    STATUS_COMPLETED = 'Completed'
    STATUS_REJECTED = 'Rejected'

    STATUS_CHOICES = [
        (STATUS_DRAFT, 'Draft'),
        (STATUS_UPLOADED, 'Uploaded'),
        (STATUS_VALIDATING, 'Validating'),
        (STATUS_VALIDATION_FAILED, 'Validation Failed'),
        (STATUS_READY_FOR_REVIEW, 'Ready for Review'),
        (STATUS_APPROVED, 'Approved'),
        (STATUS_PROCESSING, 'Processing'),
        (STATUS_COMPLETED, 'Completed'),
        (STATUS_REJECTED, 'Rejected'),
    ]

    batch_reference = models.CharField(max_length=100, unique=True, db_index=True, blank=True)
    reporting_month = models.PositiveSmallIntegerField()
    reporting_year = models.PositiveSmallIntegerField()
    financial_year = models.CharField(max_length=20)
    original_file = models.FileField(upload_to='uploads/batches/%Y/%m/', null=True, blank=True)
    original_filename = models.CharField(max_length=255, blank=True, default='')
    file_size = models.PositiveBigIntegerField(default=0)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='uploaded_batches',
    )
    status = models.CharField(max_length=30, choices=STATUS_CHOICES, default=STATUS_DRAFT, db_index=True)
    total_transactions = models.PositiveIntegerField(default=0)
    total_vendors = models.PositiveIntegerField(default=0)
    invalid_row_count = models.PositiveIntegerField(default=0)
    validation_summary = models.JSONField(default=dict, blank=True)
    rejection_reason = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    processed_at = models.DateTimeField(null=True, blank=True)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='approved_batches',
    )
    approved_at = models.DateTimeField(null=True, blank=True)
    rejected_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='rejected_batches',
    )
    rejected_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        permissions = [
            ('approve_certificatebatch', 'Can approve certificate batch'),
            ('reject_certificatebatch', 'Can reject certificate batch'),
            ('upload_certificatebatch', 'Can upload CSV to certificate batch'),
            ('process_certificatebatch', 'Can process certificate batch'),
        ]

    def save(self, *args, **kwargs):
        if not self.batch_reference:
            prefix = f"BATCH-{self.reporting_year}-{self.reporting_month:02d}"
            existing = CertificateBatch.objects.filter(batch_reference__startswith=prefix).count()
            self.batch_reference = f"{prefix}-{existing + 1:03d}"
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.batch_reference} ({self.status})"


class BatchValidationError(models.Model):
    batch = models.ForeignKey(
        CertificateBatch,
        on_delete=models.CASCADE,
        related_name='validation_errors',
    )
    row_number = models.PositiveIntegerField()
    column_name = models.CharField(max_length=150)
    error_code = models.CharField(max_length=50)
    error_message = models.TextField()
    raw_value = models.TextField(blank=True, default='')
    raw_row = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['row_number', 'id']

    def __str__(self):
        return f"Row {self.row_number} [{self.column_name}]: {self.error_code}"


class ProcessingLog(models.Model):
    batch = models.ForeignKey(
        CertificateBatch,
        on_delete=models.CASCADE,
        related_name='processing_logs',
    )
    step = models.CharField(max_length=100)
    status = models.CharField(max_length=30)
    message = models.TextField()
    details = models.JSONField(default=dict, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"{self.batch.batch_reference} - {self.step} ({self.status})"
