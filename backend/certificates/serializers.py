from rest_framework import serializers
from .models import IssuedCertificate
from .services import calculate_vendor_period_totals


class IssuedCertificateSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source='vendor.vendor_name', read_only=True)
    vendor_code = serializers.CharField(source='vendor.vendor_code', read_only=True)
    vendor_tax_id = serializers.CharField(source='vendor.tax_id', read_only=True)
    vendor_bin_id = serializers.CharField(source='vendor.bin_id', read_only=True)
    issued_by_name = serializers.CharField(source='issued_by.full_name', read_only=True, default=None)
    period_type_display = serializers.CharField(source='get_period_type_display', read_only=True)

    class Meta:
        model = IssuedCertificate
        fields = [
            'id',
            'certificate_number',
            'verification_id',
            'batch',
            'vendor_aggregation',
            'vendor',
            'vendor_code',
            'vendor_name',
            'vendor_tax_id',
            'vendor_bin_id',
            'period_type',
            'period_type_display',
            'reporting_year',
            'period_value',
            'period_label',
            'financial_year',
            'total_bill_amount',
            'total_vat',
            'total_tax',
            'total_net_amount',
            'total_net_payment_by_bank',
            'remarks',
            'status',
            'issued_by',
            'issued_by_name',
            'issued_at',
            'created_at',
        ]
        read_only_fields = [
            'id',
            'certificate_number',
            'verification_id',
            'period_label',
            'total_bill_amount',
            'total_vat',
            'total_tax',
            'total_net_amount',
            'total_net_payment_by_bank',
            'issued_by',
            'issued_at',
            'created_at',
        ]

    def validate(self, attrs):
        period_type = attrs.get('period_type', getattr(self.instance, 'period_type', IssuedCertificate.PERIOD_MONTHLY))
        period_value = attrs.get('period_value', getattr(self.instance, 'period_value', 1))

        if period_type == IssuedCertificate.PERIOD_MONTHLY and not (1 <= period_value <= 12):
            raise serializers.ValidationError({'period_value': 'Monthly period must be between 1 and 12.'})
        if period_type == IssuedCertificate.PERIOD_QUARTERLY and not (1 <= period_value <= 4):
            raise serializers.ValidationError({'period_value': 'Quarterly period must be between 1 and 4.'})
        if period_type == IssuedCertificate.PERIOD_HALF_YEARLY and not (1 <= period_value <= 2):
            raise serializers.ValidationError({'period_value': 'Half-yearly period must be between 1 and 2.'})
        if period_type == IssuedCertificate.PERIOD_ANNUAL and period_value != 1:
            raise serializers.ValidationError({'period_value': 'Annual period value must be 1.'})
        return attrs

    def create(self, validated_data):
        totals = calculate_vendor_period_totals(
            vendor=validated_data['vendor'],
            period_type=validated_data['period_type'],
            reporting_year=validated_data['reporting_year'],
            period_value=validated_data['period_value'],
        )
        validated_data['total_bill_amount'] = totals['total_bill_amount']
        validated_data['total_vat'] = totals['total_vat']
        validated_data['total_tax'] = totals['total_tax']
        validated_data['total_net_amount'] = totals['total_net_amount']
        validated_data['total_net_payment_by_bank'] = totals['total_net_payment_by_bank']
        return super().create(validated_data)
