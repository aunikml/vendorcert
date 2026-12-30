from rest_framework import serializers
from .models import Vendor


class VendorSerializer(serializers.ModelSerializer):
    transaction_count = serializers.IntegerField(source='transactions.count', read_only=True)
    latest_transaction_year = serializers.SerializerMethodField()
    latest_transaction_month = serializers.SerializerMethodField()

    class Meta:
        model = Vendor
        fields = [
            'id',
            'vendor_code',
            'vendor_name',
            'normalized_name',
            'status',
            'email',
            'phone',
            'tax_id',
            'bin_id',
            'address',
            'account_number',
            'bank_name',
            'branch_name',
            'routing_number',
            'account_name',
            'transaction_count',
            'latest_transaction_year',
            'latest_transaction_month',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'normalized_name', 'created_at', 'updated_at']

    def _latest_date(self, obj):
        tx = obj.transactions.select_related('batch').order_by('-payment_date', '-id').first()
        if not tx:
            return None, None
        if tx.payment_date:
            return tx.payment_date.year, tx.payment_date.month
        if tx.batch_id:
            return tx.batch.reporting_year, tx.batch.reporting_month
        return None, None

    def get_latest_transaction_year(self, obj):
        y, _ = self._latest_date(obj)
        return y

    def get_latest_transaction_month(self, obj):
        _, m = self._latest_date(obj)
        return m
