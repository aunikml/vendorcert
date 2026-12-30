from rest_framework import serializers
from .models import VdsCertificate, VdsTemplate
from .services import get_vendor_vds_summary, resolve_vds_mapping, VDS_FIELD_OPTIONS


class VdsTemplateSerializer(serializers.ModelSerializer):
    resolved_field_mapping = serializers.SerializerMethodField()
    available_field_options = serializers.SerializerMethodField()

    class Meta:
        model = VdsTemplate
        fields = [
            'id',
            'name',
            'is_active',
            'center_logo',
            'signature_seal_image',
            'footer_logo',
            'use_custom_logo_positions',
            'center_logo_x_mm',
            'center_logo_y_mm',
            'center_logo_width_mm',
            'center_logo_height_mm',
            'signature_x_mm',
            'signature_y_mm',
            'signature_width_mm',
            'signature_height_mm',
            'footer_logo_x_mm',
            'footer_logo_y_mm',
            'footer_logo_width_mm',
            'footer_logo_height_mm',
            'form_code',
            'govt_header',
            'nbr_header',
            'certificate_title',
            'rule_subtitle',
            'withholder_name',
            'withholder_address',
            'withholder_bin',
            'serial_prefix',
            'certification_body',
            'footnote_text',
            'signatory_name',
            'signatory_designation',
            'field_mapping',
            'resolved_field_mapping',
            'available_field_options',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'resolved_field_mapping', 'available_field_options', 'created_at', 'updated_at']

    def get_resolved_field_mapping(self, obj):
        return resolve_vds_mapping(obj)

    def get_available_field_options(self, obj):
        return {
            k: [{'value': v, 'label': lbl} for v, lbl in opts]
            for k, opts in VDS_FIELD_OPTIONS.items()
        }


class VdsCertificateSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source='vendor.vendor_name', read_only=True)
    vendor_code = serializers.CharField(source='vendor.vendor_code', read_only=True)
    vendor_bin_id = serializers.CharField(source='vendor.bin_id', read_only=True)
    vendor_tax_id = serializers.CharField(source='vendor.tax_id', read_only=True)
    challan_number = serializers.CharField(source='challan.challan_number', read_only=True, default=None)
    challan_bank = serializers.CharField(source='challan.bank_name', read_only=True, default=None)
    period_type_display = serializers.CharField(source='get_period_type_display', read_only=True)

    class Meta:
        model = VdsCertificate
        fields = [
            'id',
            'certificate_no',
            'issue_date',
            'vendor',
            'vendor_code',
            'vendor_name',
            'vendor_bin_id',
            'vendor_tax_id',
            'period_type',
            'period_type_display',
            'reporting_year',
            'period_value',
            'period_from',
            'period_to',
            'challan',
            'challan_number',
            'challan_bank',
            'total_supply_amount',
            'total_vat_amount',
            'total_vds_deducted',
            'withholder_name',
            'withholder_address',
            'withholder_bin',
            'signatory_name',
            'signatory_designation',
            'issued_by',
            'created_at',
        ]
        read_only_fields = [
            'id',
            'certificate_no',
            'period_from',
            'period_to',
            'total_supply_amount',
            'total_vat_amount',
            'total_vds_deducted',
            'issued_by',
            'created_at',
        ]

    def validate(self, attrs):
        period_type = attrs.get('period_type', VdsCertificate.PERIOD_MONTHLY)
        period_value = attrs.get('period_value', 1)
        if period_type == VdsCertificate.PERIOD_MONTHLY and not (1 <= period_value <= 12):
            raise serializers.ValidationError({'period_value': 'Monthly period must be between 1 and 12.'})
        if period_type == VdsCertificate.PERIOD_QUARTERLY and not (1 <= period_value <= 4):
            raise serializers.ValidationError({'period_value': 'Quarterly period must be between 1 and 4.'})
        if period_type == VdsCertificate.PERIOD_HALF_YEARLY and not (1 <= period_value <= 2):
            raise serializers.ValidationError({'period_value': 'Half-yearly period must be between 1 and 2.'})
        if period_type == VdsCertificate.PERIOD_ANNUAL and period_value != 1:
            raise serializers.ValidationError({'period_value': 'Annual period value must be 1.'})
        return attrs

    def create(self, validated_data):
        summary = get_vendor_vds_summary(
            vendor=validated_data['vendor'],
            period_type=validated_data['period_type'],
            reporting_year=validated_data['reporting_year'],
            period_value=validated_data['period_value'],
        )
        validated_data['period_from'] = summary['period_from']
        validated_data['period_to'] = summary['period_to']
        validated_data['total_supply_amount'] = summary['total_supply_amount']
        validated_data['total_vat_amount'] = summary['total_vat_amount']
        validated_data['total_vds_deducted'] = summary['total_vds_deducted']
        return super().create(validated_data)
