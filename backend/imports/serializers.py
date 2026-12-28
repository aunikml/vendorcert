from rest_framework import serializers
from .models import CertificateBatch, BatchValidationError, ProcessingLog


class BatchValidationErrorSerializer(serializers.ModelSerializer):
    class Meta:
        model = BatchValidationError
        fields = [
            'id',
            'row_number',
            'column_name',
            'error_code',
            'error_message',
            'raw_value',
            'created_at',
        ]


class ProcessingLogSerializer(serializers.ModelSerializer):
    created_by_name = serializers.CharField(source='created_by.full_name', read_only=True, default='System')

    class Meta:
        model = ProcessingLog
        fields = ['id', 'step', 'status', 'message', 'details', 'created_by', 'created_by_name', 'created_at']


class CertificateBatchSerializer(serializers.ModelSerializer):
    uploaded_by_name = serializers.CharField(source='uploaded_by.full_name', read_only=True, default=None)
    approved_by_name = serializers.CharField(source='approved_by.full_name', read_only=True, default=None)
    rejected_by_name = serializers.CharField(source='rejected_by.full_name', read_only=True, default=None)

    class Meta:
        model = CertificateBatch
        fields = [
            'id',
            'batch_reference',
            'reporting_month',
            'reporting_year',
            'financial_year',
            'original_file',
            'original_filename',
            'file_size',
            'uploaded_by',
            'uploaded_by_name',
            'status',
            'total_transactions',
            'total_vendors',
            'invalid_row_count',
            'validation_summary',
            'rejection_reason',
            'created_at',
            'processed_at',
            'approved_by',
            'approved_by_name',
            'approved_at',
            'rejected_by',
            'rejected_by_name',
            'rejected_at',
        ]
        read_only_fields = [
            'id',
            'batch_reference',
            'original_file',
            'original_filename',
            'file_size',
            'uploaded_by',
            'status',
            'total_transactions',
            'total_vendors',
            'invalid_row_count',
            'validation_summary',
            'rejection_reason',
            'created_at',
            'processed_at',
            'approved_by',
            'approved_at',
            'rejected_by',
            'rejected_at',
        ]

    def validate_reporting_month(self, value):
        if not 1 <= value <= 12:
            raise serializers.ValidationError('Reporting month must be between 1 and 12.')
        return value
