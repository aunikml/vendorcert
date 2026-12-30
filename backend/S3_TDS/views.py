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
from audit.services import log_audit_event
from vendors.models import Vendor
from .models import TreasuryChallan, S3TDSCertificate, Schedule3Template
from .serializers import TreasuryChallanSerializer, S3TDSCertificateSerializer, Schedule3TemplateSerializer
from .services import get_vendor_tds_summary, generate_s3_tds_pdf, render_schedule3_pdf, amount_to_words


class Schedule3TemplateView(APIView):
    permission_classes = [HasDjangoPermission]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_permissions(self):
        if self.request.method in ('PATCH', 'PUT'):
            self.required_permission = 'S3_TDS.change_schedule3template'
        else:
            self.required_permission = 'S3_TDS.view_schedule3template'
        return super().get_permissions()

    def get(self, request):
        tpl = Schedule3Template.get_active()
        return Response(Schedule3TemplateSerializer(tpl, context={'request': request}).data)

    def patch(self, request):
        tpl = Schedule3Template.get_active()
        if request.data.get('clear_left_logo') in ('true', '1', True):
            tpl.left_logo.delete(save=False)
            tpl.left_logo = None
        if request.data.get('clear_right_logo') in ('true', '1', True):
            tpl.right_logo.delete(save=False)
            tpl.right_logo = None
        if request.data.get('clear_signature_seal_image') in ('true', '1', True):
            tpl.signature_seal_image.delete(save=False)
            tpl.signature_seal_image = None

        data = request.data.copy() if hasattr(request.data, 'copy') else dict(request.data)
        if isinstance(data.get('field_mapping'), str):
            try:
                data['field_mapping'] = json.loads(data['field_mapping'])
            except ValueError:
                pass

        serializer = Schedule3TemplateSerializer(tpl, data=data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        log_audit_event(
            user=request.user,
            action='update_s3_template',
            module='S3_TDS',
            object_type='Schedule3Template',
            object_id=tpl.id,
            description=f"Updated Schedule 3 certificate template '{tpl.name}'.",
            request=request,
        )
        return Response(serializer.data)


class Schedule3TemplatePreviewPdfView(APIView):
    permission_classes = [HasDjangoPermission]
    required_permission = 'S3_TDS.view_schedule3template'

    def get(self, request):
        tpl = Schedule3Template.get_active()
        sample_vendor = SimpleNamespace(
            vendor_name='Sample Vendor Ltd',
            address='H-04, Road-16, Dhanmondi, Dhaka',
            tax_id='135062587097',
            bin_id='BIN-000100458-0101',
        )
        sample_tx = [
            SimpleNamespace(
                payment_date=date(2026, 11, 26),
                items='Sample Supply / Services',
                total_bill_amount=Decimal('100000.00'),
                tax_percentage=Decimal('2.00'),
                tax_amount=Decimal('2000.00'),
                remarks='Tax deducted @ 2%',
            )
        ]
        sample_challan = SimpleNamespace(
            challan_number='2627-0034884742',
            challan_date=date(2026, 12, 10),
            bank_name=tpl.default_challan_bank,
            challan_amount=Decimal('25000.00'),
            remarks=tpl.default_challan_remarks,
        )
        pdf_bytes = render_schedule3_pdf(
            serial_no=f"{tpl.serial_prefix}/2026120001",
            certificate_date=date(2026, 12, 10),
            vendor=sample_vendor,
            period_from=date(2026, 12, 1),
            period_to=date(2026, 12, 31),
            section_code=tpl.default_section_code,
            tx_list=sample_tx,
            total_tax_deducted=Decimal('2000.00'),
            amount_in_words=amount_to_words(Decimal('2000.00')),
            challan=sample_challan,
            signatory_name=tpl.signatory_name,
            signatory_designation=tpl.signatory_designation,
            withholder_id=tpl.withholder_id,
            signatory_contact=tpl.signatory_contact,
            template=tpl,
        )
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = 'inline; filename="schedule3_template_preview.pdf"'
        return response


class TreasuryChallanViewSet(viewsets.ModelViewSet):
    queryset = TreasuryChallan.objects.all()
    serializer_class = TreasuryChallanSerializer
    permission_classes = [HasDjangoPermission]
    permission_map = {
        'list': 'S3_TDS.view_treasurychallan',
        'retrieve': 'S3_TDS.view_treasurychallan',
        'create': 'S3_TDS.add_treasurychallan',
        'update': 'S3_TDS.change_treasurychallan',
        'partial_update': 'S3_TDS.change_treasurychallan',
        'destroy': 'S3_TDS.delete_treasurychallan',
    }
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['vendor']
    search_fields = ['challan_number', 'bank_name', 'vendor__vendor_name']
    ordering = ['-challan_date']


class S3TDSCertificateViewSet(viewsets.ModelViewSet):
    queryset = S3TDSCertificate.objects.select_related('vendor', 'challan', 'issued_by').all()
    serializer_class = S3TDSCertificateSerializer
    permission_classes = [HasDjangoPermission]
    permission_map = {
        'list': 'S3_TDS.view_s3tdscertificate',
        'retrieve': 'S3_TDS.view_s3tdscertificate',
        'create': 'S3_TDS.add_s3tdscertificate',
        'update': 'S3_TDS.change_s3tdscertificate',
        'partial_update': 'S3_TDS.change_s3tdscertificate',
        'destroy': 'S3_TDS.delete_s3tdscertificate',
        'preview': 'S3_TDS.view_s3tdscertificate',
        'preview_pdf': 'S3_TDS.view_s3tdscertificate',
        'download': 'S3_TDS.view_s3tdscertificate',
    }
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['vendor', 'period_type', 'reporting_year']
    search_fields = ['serial_no', 'vendor__vendor_name', 'vendor__tax_id', 'vendor__bin_id']
    ordering = ['-created_at']

    def perform_create(self, serializer):
        cert = serializer.save(issued_by=self.request.user)
        log_audit_event(
            user=self.request.user,
            action='create_s3_tds_certificate',
            module='S3_TDS',
            object_type='S3TDSCertificate',
            object_id=cert.id,
            description=f"Generated Schedule 3 TDS certificate {cert.serial_no} for '{cert.vendor.vendor_name}'.",
            request=self.request,
        )

    @action(detail=False, methods=['get'])
    def preview(self, request):
        vendor_id = request.query_params.get('vendor')
        period_type = request.query_params.get('period_type', S3TDSCertificate.PERIOD_MONTHLY)
        try:
            reporting_year = int(request.query_params.get('reporting_year', 2026))
            period_value = int(request.query_params.get('period_value', 1))
        except ValueError:
            return Response({'detail': 'Invalid reporting_year or period_value.'}, status=status.HTTP_400_BAD_REQUEST)

        if not vendor_id:
            return Response({'detail': 'vendor query parameter is required.'}, status=status.HTTP_400_BAD_REQUEST)

        vendor = get_object_or_404(Vendor, pk=vendor_id)
        summary = get_vendor_tds_summary(vendor, period_type, reporting_year, period_value)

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

        tx_rows = [
            {
                'id': tx.id,
                'payment_date': tx.payment_date.strftime('%d-%m-%Y') if tx.payment_date else '-',
                'items': tx.items or 'Services',
                'total_bill_amount': f"{tx.total_bill_amount:.2f}",
                'tax_percentage': f"{tx.tax_percentage}" if tx.tax_percentage is not None else None,
                'tax_amount': f"{tx.tax_amount:.2f}",
            }
            for tx in summary['transactions']
        ]
        return Response({
            'vendor': vendor.id,
            'vendor_name': vendor.vendor_name,
            'vendor_address': vendor.address,
            'vendor_tax_id': vendor.tax_id,
            'vendor_bin_id': vendor.bin_id,
            'has_tin': bool((vendor.tax_id or '').strip()),
            'period_from': summary['period_from'].strftime('%d %b %Y'),
            'period_to': summary['period_to'].strftime('%d %b %Y'),
            'transaction_count': summary['transaction_count'],
            'available_periods': available_periods,
            'transactions': tx_rows,
            'total_amount_paid': f"{summary['total_amount_paid']:.2f}",
            'total_tax_deducted': f"{summary['total_tax_deducted']:.2f}",
            'amount_in_words': summary['amount_in_words'],
        })

    @action(detail=False, methods=['get'], url_path='preview-pdf')
    def preview_pdf(self, request):
        vendor_id = request.query_params.get('vendor')
        period_type = request.query_params.get('period_type', S3TDSCertificate.PERIOD_MONTHLY)
        section_code = request.query_params.get('section_code') or Schedule3Template.get_active().default_section_code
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
        tpl = Schedule3Template.get_active()
        summary = get_vendor_tds_summary(vendor, period_type, reporting_year, period_value)

        pdf_bytes = render_schedule3_pdf(
            serial_no=f"{tpl.serial_prefix}/{reporting_year}{period_value:02d}-PREVIEW",
            certificate_date=date.today(),
            vendor=vendor,
            period_from=summary['period_from'],
            period_to=summary['period_to'],
            section_code=section_code,
            tx_list=list(summary['transactions']),
            total_tax_deducted=summary['total_tax_deducted'],
            amount_in_words=summary['amount_in_words'],
            challan=challan,
            signatory_name=tpl.signatory_name,
            signatory_designation=tpl.signatory_designation,
            withholder_id=tpl.withholder_id,
            signatory_contact=tpl.signatory_contact,
            template=tpl,
        )
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = 'inline; filename="schedule3_preview.pdf"'
        return response

    @action(detail=True, methods=['get'])
    def download(self, request, pk=None):
        cert = self.get_object()
        pdf_bytes = generate_s3_tds_pdf(cert)
        safe_name = cert.serial_no.replace('/', '_')
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = f'attachment; filename="{safe_name}.pdf"'
        return response
