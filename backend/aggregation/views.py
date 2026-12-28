from decimal import Decimal
from django.db.models import Sum, Count
from django.db.models.functions import TruncMonth
from django.shortcuts import get_object_or_404
from rest_framework import generics, filters
from rest_framework.views import APIView
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend

from accounts.permissions import HasDjangoPermission
from audit.models import AuditLog
from audit.serializers import AuditLogSerializer
from certificates.models import IssuedCertificate
from S3_TDS.models import S3TDSCertificate
from imports.models import CertificateBatch
from imports.serializers import CertificateBatchSerializer
from vendors.models import Vendor
from .models import VendorAggregation, VendorTransaction
from .serializers import VendorAggregationSerializer, VendorTransactionSerializer


class BatchAggregationListView(generics.ListAPIView):
    serializer_class = VendorAggregationSerializer
    permission_classes = [HasDjangoPermission]
    required_permission = 'aggregation.view_vendoraggregation'
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['vendor__vendor_name', 'vendor__vendor_code']
    ordering_fields = [
        'vendor__vendor_name',
        'transaction_count',
        'total_bill_amount',
        'total_vat',
        'total_tax',
        'total_net_amount',
        'total_net_payment_by_bank',
    ]
    ordering = ['vendor__vendor_name']

    def get_queryset(self):
        return VendorAggregation.objects.select_related('vendor').filter(batch_id=self.kwargs['batch_id'])

    def list(self, request, *args, **kwargs):
        batch = get_object_or_404(CertificateBatch, pk=self.kwargs['batch_id'])
        response = super().list(request, *args, **kwargs)
        totals = VendorAggregation.objects.filter(batch=batch).aggregate(
            total_bill_amount=Sum('total_bill_amount'),
            total_toll_vds_tds_not_applicable=Sum('total_toll_vds_tds_not_applicable'),
            total_net_bill_without_toll=Sum('total_net_bill_without_toll'),
            total_vat=Sum('total_vat'),
            total_tax=Sum('total_tax'),
            total_net_amount=Sum('total_net_amount'),
            total_exempted=Sum('total_exempted'),
            total_other_adjusting=Sum('total_other_adjusting'),
            total_net_payment_by_bank=Sum('total_net_payment_by_bank'),
            total_transactions=Sum('transaction_count'),
        )
        reconciliation = {
            k: str(v if v is not None else Decimal('0.00')) if k != 'total_transactions' else (v or 0)
            for k, v in totals.items()
        }
        reconciliation['total_vendors'] = VendorAggregation.objects.filter(batch=batch).count()
        response.data['reconciliation'] = reconciliation
        return response


class BatchVendorAggregationDetailView(APIView):
    permission_classes = [HasDjangoPermission]
    required_permission = 'aggregation.view_vendoraggregation'

    def get(self, request, batch_id, vendor_id):
        aggregation = get_object_or_404(
            VendorAggregation.objects.select_related('vendor', 'batch'),
            batch_id=batch_id,
            vendor_id=vendor_id,
        )
        transactions = VendorTransaction.objects.select_related('vendor').filter(
            batch_id=batch_id,
            vendor_id=vendor_id,
        ).order_by('source_row_number')
        return Response({
            'aggregation': VendorAggregationSerializer(aggregation).data,
            'transactions': VendorTransactionSerializer(transactions, many=True).data,
        })


class BatchTransactionListView(generics.ListAPIView):
    serializer_class = VendorTransactionSerializer
    permission_classes = [HasDjangoPermission]
    required_permission = 'aggregation.view_vendortransaction'
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['vendor', 'budget_code', 'payment_date']
    search_fields = ['vendor__vendor_name', 'items', 'budget_code', 'remarks']
    ordering_fields = ['source_row_number', 'total_bill_amount', 'net_payment_by_bank', 'payment_date']
    ordering = ['source_row_number']

    def get_queryset(self):
        return VendorTransaction.objects.select_related('vendor').filter(batch_id=self.kwargs['batch_id'])


class DashboardSummaryView(APIView):
    permission_classes = [HasDjangoPermission]
    required_permission = 'vendors.view_vendor'

    def get(self, request):
        total_vendors = Vendor.objects.count()
        total_certificates = IssuedCertificate.objects.count()
        total_s3_tds_certificates = S3TDSCertificate.objects.count()
        total_transactions = VendorTransaction.objects.count()
        total_batches = CertificateBatch.objects.count()
        pending_reviews = CertificateBatch.objects.filter(
            status=CertificateBatch.STATUS_READY_FOR_REVIEW
        ).count()
        approved_batches = CertificateBatch.objects.filter(
            status=CertificateBatch.STATUS_APPROVED
        ).count()

        recent_uploads = CertificateBatchSerializer(
            CertificateBatch.objects.select_related('uploaded_by').order_by('-created_at')[:5],
            many=True,
        ).data

        recent_activities = AuditLogSerializer(
            AuditLog.objects.select_related('user').order_by('-timestamp')[:8],
            many=True,
        ).data

        status_distribution = list(
            CertificateBatch.objects.values('status')
            .annotate(count=Count('id'))
            .order_by('status')
        )

        monthly_activity_qs = (
            CertificateBatch.objects.annotate(month=TruncMonth('created_at'))
            .values('month')
            .annotate(
                batches=Count('id'),
                transactions=Sum('total_transactions'),
            )
            .order_by('month')
        )
        monthly_activity = [
            {
                'month': item['month'].strftime('%Y-%m') if item['month'] else '',
                'batches': item['batches'],
                'transactions': item['transactions'] or 0,
            }
            for item in monthly_activity_qs
        ]

        return Response({
            'metrics': {
                'total_vendors': total_vendors,
                'total_certificates': total_certificates,
                'total_s3_tds_certificates': total_s3_tds_certificates,
                'total_transactions': total_transactions,
                'total_batches': total_batches,
                'pending_reviews': pending_reviews,
                'approved_batches': approved_batches,
            },
            'recent_uploads': recent_uploads,
            'recent_activities': recent_activities,
            'status_distribution': status_distribution,
            'monthly_activity': monthly_activity,
        })
