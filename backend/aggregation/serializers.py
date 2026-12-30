from rest_framework import serializers
from .models import VendorTransaction, VendorAggregation


class VendorTransactionSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source='vendor.vendor_name', read_only=True)
    vendor_code = serializers.CharField(source='vendor.vendor_code', read_only=True)

    class Meta:
        model = VendorTransaction
        fields = [
            'id',
            'batch',
            'vendor',
            'vendor_code',
            'vendor_name',
            'items',
            'total_bill_amount',
            'toll_vds_tds_not_applicable',
            'net_bill_without_toll',
            'vat_percentage',
            'vat_amount',
            'tax_percentage',
            'tax_amount',
            'net_amount',
            'exempted_amount',
            'other_adjusting',
            'net_payment_by_bank',
            'budget_code',
            'section_code',
            'tds_challan',
            'vds_challan',
            'remarks',
            'payment_date',
            'source_row_number',
        ]


class VendorAggregationSerializer(serializers.ModelSerializer):
    vendor_name = serializers.CharField(source='vendor.vendor_name', read_only=True)
    vendor_code = serializers.CharField(source='vendor.vendor_code', read_only=True)
    vendor_status = serializers.CharField(source='vendor.status', read_only=True)

    class Meta:
        model = VendorAggregation
        fields = [
            'id',
            'batch',
            'vendor',
            'vendor_code',
            'vendor_name',
            'vendor_status',
            'transaction_count',
            'total_bill_amount',
            'total_toll_vds_tds_not_applicable',
            'total_net_bill_without_toll',
            'total_vat',
            'total_tax',
            'total_net_amount',
            'total_exempted',
            'total_other_adjusting',
            'total_net_payment_by_bank',
            'created_at',
        ]
