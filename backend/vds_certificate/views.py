from datetime import date
import json
from decimal import Decimal
from types import SimpleNamespace
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.response import Response
from rest_framework.views import APIView
from django_filters.rest_framework import DjangoFilterBackend

from accounts.permissions import HasDjangoPermission
from aggregation.models import VendorTransaction
from audit.services import log_audit_event
from vendors.models import Vendor
from S3_TDS.models import TreasuryChallan
from .models import VdsCertificate, VdsTemplate
from .serializers import VdsCertificateSerializer, VdsTemplateSerializer
from .services import get_vendor_vds_summary, generate_vds_certificate_pdf, render_vds_pdf


class VdsTemplateView(APIView):
    permission_classes = [HasDjangoPermission]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method in ('PATCH', 'PUT'):
            self.required_permission = 'vds_certificate.change_vdstemplate'
        else:
            self.required_permission = 'vds_certificate.view_vdstemplate'
        return super().get_permissions()

    def get(self, request):
        tpl = VdsTemplate.get_active()
        return Response(VdsTemplateSerializer(tpl, context={'request': request}).data)

    def patch(self, request):
        tpl = VdsTemplate.get_active()
        if request.data.get('clear_center_logo') in ('true', '1', True):
            tpl.center_logo.delete(save=False)
            tpl.center_logo = None
        if request.data.get('clear_signature_seal_image') in ('true', '1', True):
            tpl.signature_seal_image.delete(save=False)
            tpl.signature_seal_image = None
        if request.data.get('clear_footer_logo') in ('true', '1', True):
            tpl.footer_logo.delete(save=False)
            tpl.footer_logo = None

        data = request.data.copy() if hasattr(request.data, 'copy') else dict(request.data)
        if isinstance(data.get('field_mapping'), str):
            try:
                data['field_mapping'] = json.loads(data['field_mapping'])
            except ValueError:
                pass

        serializer = VdsTemplateSerializer(tpl, data=data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        log_audit_event(
            user=request.user,
            action='update_vds_template',
            module='vds_certificate',
            object_type='VdsTemplate',
            object_id=tpl.id,
            description=f"Updated VDS (Mushak 6.6) template '{tpl.name}'.",
            request=request,
        )
        return Response(serializer.data)


class VdsTemplatePreviewPdfView(APIView):
    permission_classes = [HasDjangoPermission]
    required_permission = 'vds_certificate.view_vdstemplate'

    def get(self, request):
        tpl = VdsTemplate.get_active()
        sample_vendor = SimpleNamespace(vendor_name='California Fried Chicken & Pastry Shop', bin_id='000522959-0201')
        sample_tx = [
            SimpleNamespace(total_bill_amount=Decimal('432900.00'), vat_amount=Decimal('20614.00')),
            SimpleNamespace(total_bill_amount=Decimal('484650.00'), vat_amount=Decimal('23079.00')),
        ]
        sample_challan = SimpleNamespace(
            challan_number='2627-0034884347',
            challan_date=date(2026, 12, 10),
            challan_amount=Decimal('315646.00'),
        )
        pdf_bytes = render_vds_pdf(
            certificate_no=f"{tpl.serial_prefix}/2026/11-001",
            issue_date=date(2026, 12, 10),
            vendor=sample_vendor,
            tx_list=sample_tx,
            total_supply_amount=Decimal('917550.00'),
            total_vat_amount=Decimal('43693.00'),
            total_vds_deducted=Decimal('43693.00'),
            challan=sample_challan,
            template=tpl,
        )
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = 'inline; filename="vds_template_preview.pdf"'
        return response


class VdsCertificateViewSet(viewsets.ModelViewSet):
    queryset = VdsCertificate.objects.select_related('vendor', 'challan', 'issued_by').all()
    serializer_class = VdsCertificateSerializer
    permission_classes = [HasDjangoPermission]
    permission_map = {
        'list': 'vds_certificate.view_vdscertificate',
        'retrieve': 'vds_certificate.view_vdscertificate',
        'create': 'vds_certificate.add_vdscertificate',
        'update': 'vds_certificate.change_vdscertificate',
        'partial_update': 'vds_certificate.change_vdscertificate',
        'destroy': 'vds_certificate.delete_vdscertificate',
        'preview': 'vds_certificate.view_vdscertificate',
        'preview_pdf': 'vds_certificate.view_vdscertificate',
        'download': 'vds_certificate.view_vdscertificate',
    }
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['vendor', 'period_type', 'reporting_year']
    search_fields = ['certificate_no', 'vendor__vendor_name', 'vendor__bin_id', 'vendor__tax_id']
    ordering = ['-created_at']

    def perform_create(self, serializer):
        cert = serializer.save(issued_by=self.request.user)
        log_audit_event(
            user=self.request.user,
            action='create_vds_certificate',
            module='vds_certificate',
            object_type='VdsCertificate',
            object_id=cert.id,
            description=f"Generated VDS Certificate (Mushak 6.6) {cert.certificate_no} for '{cert.vendor.vendor_name}'.",
            request=self.request,
        )

    @action(detail=False, methods=['get'])
    def preview(self, request):
        vendor_id = request.query_params.get('vendor')
        period_type = request.query_params.get('period_type', VdsCertificate.PERIOD_MONTHLY)
        try:
            reporting_year = int(request.query_params.get('reporting_year', 2026))
            period_value = int(request.query_params.get('period_value', 1))
        except ValueError:
            return Response({'detail': 'Invalid reporting_year or period_value.'}, status=status.HTTP_400_BAD_REQUEST)

        if not vendor_id:
            return Response({'detail': 'vendor query parameter is required.'}, status=status.HTTP_400_BAD_REQUEST)

        vendor = get_object_or_404(Vendor, pk=vendor_id)
        summary = get_vendor_vds_summary(vendor, period_type, reporting_year, period_value)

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
            'vendor_bin_id': vendor.bin_id,
            'vendor_tax_id': vendor.tax_id,
            'period_from': summary['period_from'].strftime('%d %b %Y'),
            'period_to': summary['period_to'].strftime('%d %b %Y'),
            'transaction_count': summary['transaction_count'],
            'available_periods': available_periods,
            'total_supply_amount': f"{summary['total_supply_amount']:.2f}",
            'total_vat_amount': f"{summary['total_vat_amount']:.2f}",
            'total_vds_deducted': f"{summary['total_vds_deducted']:.2f}",
        })

    @action(detail=False, methods=['get'], url_path='preview-pdf')
    def preview_pdf(self, request):
        vendor_id = request.query_params.get('vendor')
        period_type = request.query_params.get('period_type', VdsCertificate.PERIOD_MONTHLY)
        challan_id = request.query_params.get('challan')
        try:
            reporting_year = int(request.query_params.get('reporting_year', 2026))
            period_value = int(request.query_params.get('period_value', 1))
        except ValueError:
            return Response({'detail': 'Invalid reporting_year or period_value.'}, status=status.HTTP_400_BAD_REQUEST)

        if not vendor_id:
            return Response({'detail': 'vendor query parameter is required.'}, status=status.HTTP_400_BAD_REQUEST)

        vendor = get_object_or_404(Vendor, pk=vendor_id)
        challan = TreasuryChallan.objects.filter(pk=challan_id).first() if challan_id else None
        tpl = VdsTemplate.get_active()
        summary = get_vendor_vds_summary(vendor, period_type, reporting_year, period_value)

        pdf_bytes = render_vds_pdf(
            certificate_no=f"{tpl.serial_prefix}/{reporting_year}/{period_value:02d}-PREVIEW",
            issue_date=date.today(),
            vendor=vendor,
            tx_list=list(summary['transactions']),
            total_supply_amount=summary['total_supply_amount'],
            total_vat_amount=summary['total_vat_amount'],
            total_vds_deducted=summary['total_vds_deducted'],
            challan=challan,
            template=tpl,
        )
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = 'inline; filename="vds_preview.pdf"'
        return response

    @action(detail=True, methods=['get'])
    def download(self, request, pk=None):
        cert = self.get_object()
        pdf_bytes = generate_vds_certificate_pdf(cert)
        safe_name = cert.certificate_no.replace('/', '_')
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="{safe_name}.pdf"'
        return response
