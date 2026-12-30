from rest_framework import serializers
from .models import TreasuryChallan, S3TDSCertificate, Schedule3Template
from .services import get_vendor_tds_summary, resolve_s3_mapping, S3_FIELD_OPTIONS


class Schedule3TemplateSerializer(serializers.ModelSerializer):
    resolved_field_mapping = serializers.SerializerMethodField()
    available_field_options = serializers.SerializerMethodField()

    class Meta:
        model = Schedule3Template
        fields = [
            'id',
            'name',
            'is_active',
            'left_logo',
            'right_logo',
            'signature_seal_image',
            'header_title',
            'header_subtitle',
            'certificate_title',
            'serial_prefix',
            'default_section_code',
            'default_challan_bank',
            'default_challan_remarks',
            'footer_note',
            'certification_text',
            'signatory_name',
            'signatory_designation',
            'withholder_id',
            'signatory_contact',
            'show_bin_id',
            'use_custom_logo_positions',
            'left_logo_x_mm',
            'left_logo_y_mm',
            'left_logo_width_mm',
            'left_logo_height_mm',
            'right_logo_x_mm',
            'right_logo_y_mm',
            'right_logo_width_mm',
            'right_logo_height_mm',
            'signature_x_mm',
            'signature_y_mm',
            'signature_width_mm',
            'signature_height_mm',
            'vds_withholder_name',
            'vds_withholder_address',
            'vds_withholder_bin',
            'field_mapping',
            'resolved_field_mapping',
            'available_field_options',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'resolved_field_mapping', 'available_field_options', 'created_at', 'updated_at']

    def get_resolved_field_mapping(self, obj):
        return resolve_s3_mapping(obj)

    def get_available_field_options(self, obj):
        return {
            k: [{'value': v, 'label': lbl} for v, lbl in opts]
            for k, opts in S3_FIELD_OPTIONS.items()
        }


class TreasuryChallanSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source='vendor.vendor_name', read_only=True, default=None)

    class Meta:
        model = TreasuryChallan
        fields = [
            'id',
            'vendor',
            'vendor_name',
            'challan_number',
            'challan_date',
            'bank_name',
            'challan_amount',
            'remarks',
            'created_at',
        ]
        read_only_fields = ['id', 'created_at']


class S3TDSCertificateSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source='vendor.vendor_name', read_only=True)
    vendor_code = serializers.CharField(source='vendor.vendor_code', read_only=True)
    vendor_tax_id = serializers.CharField(source='vendor.tax_id', read_only=True)
    vendor_bin_id = serializers.CharField(source='vendor.bin_id', read_only=True)
    vendor_address = serializers.CharField(source='vendor.address', read_only=True)
    challan_number = serializers.CharField(source='challan.challan_number', read_only=True, default=None)
    challan_bank = serializers.CharField(source='challan.bank_name', read_only=True, default=None)
    period_type_display = serializers.CharField(source='get_period_type_display', read_only=True)

    class Meta:
        model = S3TDSCertificate
        fields = [
            'id',
            'serial_no',
            'certificate_date',
            'vendor',
            'vendor_code',
            'vendor_name',
            'vendor_tax_id',
            'vendor_bin_id',
            'vendor_address',
            'period_type',
            'period_type_display',
            'reporting_year',
            'period_value',
            'period_from',
            'period_to',
            'section_code',
            'challan',
            'challan_number',
            'challan_bank',
            'total_amount_paid',
            'total_tax_deducted',
            'amount_in_words',
            'signatory_name',
            'signatory_designation',
            'withholder_id',
            'signatory_contact',
            'issued_by',
            'created_at',
        ]
        read_only_fields = [
            'id',
            'serial_no',
            'period_from',
            'period_to',
            'total_amount_paid',
            'total_tax_deducted',
            'amount_in_words',
            'issued_by',
            'created_at',
        ]

    def validate(self, attrs):
        period_type = attrs.get('period_type', S3TDSCertificate.PERIOD_MONTHLY)
        period_value = attrs.get('period_value', 1)
        if period_type == S3TDSCertificate.PERIOD_MONTHLY and not (1 <= period_value <= 12):
            raise serializers.ValidationError({'period_value': 'Monthly period must be between 1 and 12.'})
        if period_type == S3TDSCertificate.PERIOD_QUARTERLY and not (1 <= period_value <= 4):
            raise serializers.ValidationError({'period_value': 'Quarterly period must be between 1 and 4.'})
        if period_type == S3TDSCertificate.PERIOD_HALF_YEARLY and not (1 <= period_value <= 2):
            raise serializers.ValidationError({'period_value': 'Half-yearly period must be between 1 and 2.'})
        if period_type == S3TDSCertificate.PERIOD_ANNUAL and period_value != 1:
            raise serializers.ValidationError({'period_value': 'Annual period value must be 1.'})
        return attrs

    def create(self, validated_data):
        summary = get_vendor_tds_summary(
            vendor=validated_data['vendor'],
            period_type=validated_data['period_type'],
            reporting_year=validated_data['reporting_year'],
            period_value=validated_data['period_value'],
        )
        validated_data['period_from'] = summary['period_from']
        validated_data['period_to'] = summary['period_to']
        validated_data['total_amount_paid'] = summary['total_amount_paid']
        validated_data['total_tax_deducted'] = summary['total_tax_deducted']
        validated_data['amount_in_words'] = summary['amount_in_words']
        return super().create(validated_data)
