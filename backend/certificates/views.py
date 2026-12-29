from datetime import date
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend

from accounts.permissions import HasDjangoPermission
from audit.services import log_audit_event
from vendors.models import Vendor
from S3_TDS.models import Schedule3Template, TreasuryChallan
from S3_TDS.services import get_vendor_tds_summary, render_schedule3_pdf, amount_to_words
from .models import IssuedCertificate
from .serializers import IssuedCertificateSerializer
from .services import generate_certificate_pdf, calculate_vendor_period_totals


class IssuedCertificateViewSet(viewsets.ModelViewSet):
    queryset = IssuedCertificate.objects.select_related('vendor', 'issued_by').all()
    serializer_class = IssuedCertificateSerializer
    permission_classes = [HasDjangoPermission]
    permission_map = {
        'list': 'certificates.view_issuedcertificate',
        'retrieve': 'certificates.view_issuedcertificate',
        'create': 'certificates.add_issuedcertificate',
        'update': 'certificates.change_issuedcertificate',
        'partial_update': 'certificates.change_issuedcertificate',
        'destroy': 'certificates.delete_issuedcertificate',
        'download': 'certificates.view_issuedcertificate',
        'preview': 'certificates.view_issuedcertificate',
        'preview_pdf': 'certificates.view_issuedcertificate',
    }
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['vendor', 'period_type', 'reporting_year', 'status']
    search_fields = ['certificate_number', 'vendor__vendor_name', 'vendor__vendor_code', 'vendor__bin_id', 'period_label']
    ordering_fields = ['created_at', 'issued_at', 'reporting_year', 'total_net_payment_by_bank']
    ordering = ['-created_at']

    def perform_create(self, serializer):
        cert = serializer.save(issued_by=self.request.user)
        log_audit_event(
            user=self.request.user,
            action='create_certificate',
            module='certificates',
            object_type='IssuedCertificate',
            object_id=cert.id,
            description=(
                f"Generated {cert.get_period_type_display()} certificate {cert.certificate_number} "
                f"for vendor '{cert.vendor.vendor_name}' ({cert.period_label})."
            ),
            request=self.request,
            metadata={
                'period_type': cert.period_type,
                'period_label': cert.period_label,
                'vendor_id': cert.vendor_id,
            },
        )

    @action(detail=False, methods=['get'])
    def preview(self, request):
        vendor_id = request.query_params.get('vendor')
        period_type = request.query_params.get('period_type', IssuedCertificate.PERIOD_MONTHLY)
        try:
            reporting_year = int(request.query_params.get('reporting_year', 2026))
            period_value = int(request.query_params.get('period_value', 1))
        except ValueError:
            return Response({'detail': 'Invalid reporting_year or period_value.'}, status=status.HTTP_400_BAD_REQUEST)

        if not vendor_id:
            return Response({'detail': 'vendor query parameter is required.'}, status=status.HTTP_400_BAD_REQUEST)

        vendor = get_object_or_404(Vendor, pk=vendor_id)
        totals = calculate_vendor_period_totals(vendor, period_type, reporting_year, period_value)

        from aggregation.models import VendorTransaction
        period_counts = {}
        for tx in VendorTransaction.objects.select_related('batch').filter(vendor=vendor):
            y = tx.payment_date.year if tx.payment_date else (tx.batch.reporting_year if tx.batch_id else None)
            m = tx.payment_date.month if tx.payment_date else (tx.batch.reporting_month if tx.batch_id else None)
            if y and m:
                key = (y, m)
                period_counts[key] = period_counts.get(key, 0) + 1
        available_periods = [
            {'year': y, 'month': m, 'count': c}
            for (y, m), c in sorted(period_counts.items(), reverse=True)
        ]

        return Response({
            'vendor': vendor.id,
            'vendor_name': vendor.vendor_name,
            'vendor_code': vendor.vendor_code,
            'vendor_bin_id': vendor.bin_id,
            'period_type': period_type,
            'reporting_year': reporting_year,
            'period_value': period_value,
            'period_label': IssuedCertificate.build_period_label(period_type, period_value, reporting_year),
            'transaction_count': totals['transaction_count'],
            'available_periods': available_periods,
            'total_bill_amount': f"{totals['total_bill_amount']:.2f}",
            'total_vat': f"{totals['total_vat']:.2f}",
            'total_tax': f"{totals['total_tax']:.2f}",
            'total_net_amount': f"{totals['total_net_amount']:.2f}",
            'total_net_payment_by_bank': f"{totals['total_net_payment_by_bank']:.2f}",
        })

    @action(detail=False, methods=['get'], url_path='preview-pdf')
    def preview_pdf(self, request):
        vendor_id = request.query_params.get('vendor')
        period_type = request.query_params.get('period_type', IssuedCertificate.PERIOD_MONTHLY)
        try:
            reporting_year = int(request.query_params.get('reporting_year', 2026))
            period_value = int(request.query_params.get('period_value', 1))
        except ValueError:
            return Response({'detail': 'Invalid reporting_year or period_value.'}, status=status.HTTP_400_BAD_REQUEST)

        if not vendor_id:
            return Response({'detail': 'vendor query parameter is required.'}, status=status.HTTP_400_BAD_REQUEST)

        vendor = get_object_or_404(Vendor, pk=vendor_id)
        summary = get_vendor_tds_summary(vendor, period_type, reporting_year, period_value)
        tpl = Schedule3Template.get_active()
        challan = TreasuryChallan.objects.order_by('-challan_date', '-id').first()
        pdf_bytes = render_schedule3_pdf(
            serial_no=f"CERT-{reporting_year}-{period_value:02d}-PREVIEW",
            certificate_date=timezone.localdate(),
            vendor=vendor,
            period_from=summary['period_from'],
            period_to=summary['period_to'],
            section_code=tpl.default_section_code,
            tx_list=list(summary['transactions']),
            total_tax_deducted=summary['total_tax_deducted'],
            amount_in_words=amount_to_words(summary['total_tax_deducted']),
            challan=challan,
            signatory_name=request.user.full_name or tpl.signatory_name,
            template=tpl,
        )
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = 'inline; filename="certificate_preview.pdf"'
        return response

    @action(detail=True, methods=['get'])
    def download(self, request, pk=None):
        cert = self.get_object()
        pdf_bytes = generate_certificate_pdf(cert)
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="{cert.certificate_number}.pdf"'
        return response
