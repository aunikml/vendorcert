from datetime import datetime
import json
from decimal import Decimal, InvalidOperation
import openpyxl
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Q, Sum, ProtectedError
from django.utils import timezone
from rest_framework import viewsets, filters, status
from rest_framework.decorators import action
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from rest_framework.response import Response
from django_filters.rest_framework import DjangoFilterBackend

from accounts.permissions import HasDjangoPermission
from aggregation.models import VendorTransaction, VendorAggregation
from aggregation.serializers import VendorTransactionSerializer
from audit.services import log_audit_event
from imports.models import CertificateBatch
from imports.serializers import BatchValidationErrorSerializer
from imports.services import validate_batch_csv, process_batch_csv
from organizations.models import Organization
from .excel_services import inspect_xlsx_workbook, sheet_to_csv_bytes, parse_vendor_master_rows
from .models import Vendor, normalize_vendor_name
from .serializers import VendorSerializer


class VendorViewSet(viewsets.ModelViewSet):
    queryset = Vendor.objects.all()
    serializer_class = VendorSerializer
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    permission_classes = [HasDjangoPermission]
    permission_map = {
        'list': 'vendors.view_vendor',
        'retrieve': 'vendors.view_vendor',
        'create': 'vendors.add_vendor',
        'update': 'vendors.change_vendor',
        'partial_update': 'vendors.change_vendor',
        'destroy': 'vendors.delete_vendor',
        'transactions': 'aggregation.view_vendortransaction',
        'upload_csv': 'vendors.add_vendor',
        'upload_vendors': 'vendors.add_vendor',
        'inspect_xlsx': 'vendors.add_vendor',
        'import_xlsx': 'vendors.add_vendor',
    }
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['status']
    search_fields = [
        'vendor_code', 'vendor_name', 'email', 'phone', 'tax_id', 'bin_id',
        'account_number', 'bank_name', 'routing_number', 'account_name',
    ]
    ordering_fields = ['vendor_name', 'vendor_code', 'status', 'created_at']
    ordering = ['vendor_name']

    def perform_create(self, serializer):
        vendor = serializer.save()
        log_audit_event(
            user=self.request.user,
            action='create_vendor',
            module='vendors',
            object_type='Vendor',
            object_id=vendor.id,
            description=f"Created vendor '{vendor.vendor_name}' ({vendor.vendor_code}).",
            request=self.request,
        )

    def perform_update(self, serializer):
        vendor = serializer.save()
        log_audit_event(
            user=self.request.user,
            action='update_vendor',
            module='vendors',
            object_type='Vendor',
            object_id=vendor.id,
            description=f"Updated vendor '{vendor.vendor_name}' ({vendor.vendor_code}).",
            request=self.request,
        )

    def destroy(self, request, *args, **kwargs):
        vendor = self.get_object()
        vendor_id = vendor.id
        vendor_name = vendor.vendor_name
        vendor_code = vendor.vendor_code
        try:
            vendor.delete()
        except ProtectedError:
            return Response(
                {'detail': 'Cannot delete vendor with existing transactions or issued certificates. Set status to Inactive instead.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        log_audit_event(
            user=request.user,
            action='delete_vendor',
            module='vendors',
            object_type='Vendor',
            object_id=vendor_id,
            description=f"Deleted vendor '{vendor_name}' ({vendor_code}).",
            request=request,
        )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['get', 'post'])
    def transactions(self, request, pk=None):
        vendor = self.get_object()
        if request.method == 'POST':
            if not (request.user.is_superuser or request.user.has_perm('vendors.change_vendor')):
                return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

            def _dec(key, default='0.00'):
                raw = str(request.data.get(key, '') or '').strip()
                if not raw:
                    return Decimal(default)
                try:
                    return Decimal(raw.replace(',', '')).quantize(Decimal('0.01'))
                except InvalidOperation:
                    raise ValueError(f"Invalid numeric value for {key}.")

            pdate_raw = (request.data.get('payment_date') or '').strip()
            pdate = None
            if pdate_raw:
                try:
                    pdate = datetime.strptime(pdate_raw, '%Y-%m-%d').date()
                except ValueError:
                    return Response({'detail': 'payment_date must be YYYY-MM-DD.'}, status=status.HTTP_400_BAD_REQUEST)

            ref_date = pdate or timezone.localdate()
            try:
                total_bill = _dec('total_bill_amount')
                vat_pct = _dec('vat_percentage') if request.data.get('vat_percentage') not in (None, '') else None
                vat_amt = _dec('vat_amount')
                tax_pct = _dec('tax_percentage') if request.data.get('tax_percentage') not in (None, '') else None
                tax_amt = _dec('tax_amount')
                net_amt = _dec('net_amount') if request.data.get('net_amount') not in (None, '') else (total_bill - vat_amt - tax_amt)
                net_bank = _dec('net_payment_by_bank') if request.data.get('net_payment_by_bank') not in (None, '') else net_amt
            except ValueError as exc:
                return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

            batch, _ = CertificateBatch.objects.get_or_create(
                batch_reference=f"MANUAL-{ref_date.year}-{ref_date.month:02d}",
                defaults={
                    'reporting_month': ref_date.month,
                    'reporting_year': ref_date.year,
                    'financial_year': f"{ref_date.year}-{ref_date.year + 1}",
                    'uploaded_by': request.user,
                    'status': CertificateBatch.STATUS_APPROVED,
                },
            )
            next_row = (VendorTransaction.objects.filter(batch=batch).order_by('-source_row_number').values_list('source_row_number', flat=True).first() or 0) + 1
            tx = VendorTransaction.objects.create(
                batch=batch,
                vendor=vendor,
                items=(request.data.get('items') or '').strip(),
                total_bill_amount=total_bill,
                net_bill_without_toll=total_bill,
                vat_percentage=vat_pct,
                vat_amount=vat_amt,
                tax_percentage=tax_pct,
                tax_amount=tax_amt,
                net_amount=net_amt,
                net_payment_by_bank=net_bank,
                budget_code=(request.data.get('budget_code') or '').strip(),
                remarks=(request.data.get('remarks') or '').strip(),
                payment_date=pdate,
                source_row_number=next_row,
            )
            log_audit_event(
                user=request.user,
                action='create_vendor_transaction',
                module='vendors',
                object_type='VendorTransaction',
                object_id=tx.id,
                description=f"Added transaction for '{vendor.vendor_name}' ({total_bill}).",
                request=request,
            )
            return Response(VendorTransactionSerializer(tx).data, status=status.HTTP_201_CREATED)

        qs = VendorTransaction.objects.select_related('batch').filter(vendor=vendor)

        year = request.query_params.get('year')
        month = request.query_params.get('month')
        search = (request.query_params.get('search') or '').strip()

        if year:
            try:
                y = int(year)
                qs = qs.filter(
                    Q(payment_date__year=y) | Q(payment_date__isnull=True, batch__reporting_year=y)
                )
            except ValueError:
                pass

        if month:
            try:
                m = int(month)
                qs = qs.filter(
                    Q(payment_date__month=m) | Q(payment_date__isnull=True, batch__reporting_month=m)
                )
            except ValueError:
                pass

        if search:
            qs = qs.filter(
                Q(items__icontains=search)
                | Q(budget_code__icontains=search)
                | Q(remarks__icontains=search)
            )

        qs = qs.order_by('-payment_date', 'source_row_number')

        agg = qs.aggregate(
            total_bill_amount=Sum('total_bill_amount'),
            total_vat=Sum('vat_amount'),
            total_tax=Sum('tax_amount'),
            total_net_amount=Sum('net_amount'),
            total_net_payment_by_bank=Sum('net_payment_by_bank'),
        )
        summary = {
            'transaction_count': qs.count(),
            'total_bill_amount': f"{(agg['total_bill_amount'] or Decimal('0.00')):.2f}",
            'total_vat': f"{(agg['total_vat'] or Decimal('0.00')):.2f}",
            'total_tax': f"{(agg['total_tax'] or Decimal('0.00')):.2f}",
            'total_net_amount': f"{(agg['total_net_amount'] or Decimal('0.00')):.2f}",
            'total_net_payment_by_bank': f"{(agg['total_net_payment_by_bank'] or Decimal('0.00')):.2f}",
        }

        page = self.paginate_queryset(qs)
        if page is not None:
            serializer = VendorTransactionSerializer(page, many=True)
            resp = self.get_paginated_response(serializer.data)
            resp.data['summary'] = summary
            return resp

        serializer = VendorTransactionSerializer(qs, many=True)
        return Response({'results': serializer.data, 'count': qs.count(), 'summary': summary})

    @action(detail=True, methods=['patch', 'delete'], url_path=r'transactions/(?P<tx_id>\d+)')
    def transaction_detail(self, request, pk=None, tx_id=None):
        """Update or delete a single transaction belonging to this vendor."""
        vendor = self.get_object()
        if not (request.user.is_superuser or request.user.has_perm('vendors.change_vendor')):
            return Response({'detail': 'Permission denied.'}, status=status.HTTP_403_FORBIDDEN)

        tx = VendorTransaction.objects.select_related('batch').filter(pk=tx_id, vendor=vendor).first()
        if not tx:
            return Response({'detail': 'Transaction not found for this vendor.'}, status=status.HTTP_404_NOT_FOUND)

        if request.method == 'DELETE':
            batch = tx.batch
            tx_pk = tx.id
            tx.delete()
            self._sync_vendor_aggregation(batch, vendor)
            log_audit_event(
                user=request.user,
                action='delete_vendor_transaction',
                module='vendors',
                object_type='VendorTransaction',
                object_id=tx_pk,
                description=f"Deleted transaction #{tx_pk} for '{vendor.vendor_name}'.",
                request=request,
            )
            return Response(status=status.HTTP_204_NO_CONTENT)

        def _parse_dec(key, allow_null=False):
            raw = request.data.get(key)
            if raw is None or str(raw).strip() == '':
                return None if allow_null else Decimal('0.00')
            try:
                return Decimal(str(raw).strip().replace(',', '')).quantize(Decimal('0.01'))
            except InvalidOperation:
                raise ValueError(f"Invalid numeric value for {key}.")

        if 'payment_date' in request.data:
            pdate_raw = (request.data.get('payment_date') or '').strip()
            if not pdate_raw:
                tx.payment_date = None
            else:
                try:
                    tx.payment_date = datetime.strptime(pdate_raw, '%Y-%m-%d').date()
                except ValueError:
                    return Response({'detail': 'payment_date must be YYYY-MM-DD.'}, status=status.HTTP_400_BAD_REQUEST)

        for str_field in ('items', 'budget_code', 'remarks'):
            if str_field in request.data:
                setattr(tx, str_field, (request.data.get(str_field) or '').strip())

        try:
            for dec_field in (
                'total_bill_amount',
                'toll_vds_tds_not_applicable',
                'net_bill_without_toll',
                'vat_amount',
                'tax_amount',
                'net_amount',
                'exempted_amount',
                'other_adjusting',
                'net_payment_by_bank',
            ):
                if dec_field in request.data:
                    setattr(tx, dec_field, _parse_dec(dec_field, allow_null=False))

            for nullable_dec in ('vat_percentage', 'tax_percentage'):
                if nullable_dec in request.data:
                    setattr(tx, nullable_dec, _parse_dec(nullable_dec, allow_null=True))
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        if 'total_bill_amount' in request.data and 'net_bill_without_toll' not in request.data:
            tx.net_bill_without_toll = tx.total_bill_amount - (tx.toll_vds_tds_not_applicable or Decimal('0.00'))

        tx.save()
        self._sync_vendor_aggregation(tx.batch, vendor)
        log_audit_event(
            user=request.user,
            action='update_vendor_transaction',
            module='vendors',
            object_type='VendorTransaction',
            object_id=tx.id,
            description=f"Updated transaction #{tx.id} for '{vendor.vendor_name}' ({tx.total_bill_amount}).",
            request=request,
        )
        return Response(VendorTransactionSerializer(tx).data)

    @staticmethod
    def _sync_vendor_aggregation(batch, vendor):
        """Keep VendorAggregation in sync when a vendor's transaction is edited or deleted."""
        if not batch:
            return
        qs = VendorTransaction.objects.filter(batch=batch, vendor=vendor)
        cnt = qs.count()
        if cnt == 0:
            VendorAggregation.objects.filter(batch=batch, vendor=vendor).delete()
            return
        agg_record = VendorAggregation.objects.filter(batch=batch, vendor=vendor).first()
        if not agg_record:
            return
        sums = qs.aggregate(
            total_bill_amount=Sum('total_bill_amount'),
            total_toll_vds_tds_not_applicable=Sum('toll_vds_tds_not_applicable'),
            total_net_bill_without_toll=Sum('net_bill_without_toll'),
            total_vat=Sum('vat_amount'),
            total_tax=Sum('tax_amount'),
            total_net_amount=Sum('net_amount'),
            total_exempted=Sum('exempted_amount'),
            total_other_adjusting=Sum('other_adjusting'),
            total_net_payment_by_bank=Sum('net_payment_by_bank'),
        )
        agg_record.transaction_count = cnt
        for k, v in sums.items():
            setattr(agg_record, k, v or Decimal('0.00'))
        agg_record.save()

    @action(detail=False, methods=['post'], url_path='upload-csv', parser_classes=[MultiPartParser, FormParser])
    def upload_csv(self, request):
        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            return Response({'detail': 'No CSV file provided.'}, status=status.HTTP_400_BAD_REQUEST)
        if not uploaded_file.name.lower().endswith('.csv'):
            return Response({'detail': 'Only .csv files are accepted.'}, status=status.HTTP_400_BAD_REQUEST)

        org = Organization.get_settings()
        max_bytes = org.max_upload_size_mb * 1024 * 1024
        if uploaded_file.size > max_bytes:
            return Response(
                {'detail': f'File exceeds maximum allowed size of {org.max_upload_size_mb} MB.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = timezone.now()
        try:
            reporting_month = int(request.data.get('reporting_month', now.month))
            reporting_year = int(request.data.get('reporting_year', now.year))
        except (TypeError, ValueError):
            return Response(
                {'detail': 'reporting_month and reporting_year must be valid integers.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not (1 <= reporting_month <= 12):
            return Response({'detail': 'reporting_month must be between 1 and 12.'}, status=status.HTTP_400_BAD_REQUEST)

        batch = CertificateBatch.objects.create(
            batch_reference=f"IMP-{reporting_year}-{reporting_month:02d}-{now.strftime('%H%M%S-%f')}",
            reporting_month=reporting_month,
            reporting_year=reporting_year,
            financial_year=f"{reporting_year}-{reporting_year + 1}",
            original_file=uploaded_file,
            original_filename=uploaded_file.name,
            file_size=uploaded_file.size,
            uploaded_by=request.user,
            status=CertificateBatch.STATUS_UPLOADED,
        )

        validation = validate_batch_csv(batch, user=request.user, request=request)
        if not validation.get('is_valid'):
            errors = BatchValidationErrorSerializer(batch.validation_errors.all()[:50], many=True).data
            return Response(
                {
                    'detail': 'CSV validation failed.',
                    'validation': validation,
                    'errors': errors,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        result = process_batch_csv(batch, user=request.user, request=request)
        return Response(
            {
                'detail': 'CSV imported successfully.',
                'validation': validation,
                'total_transactions': result['total_transactions'],
                'total_vendors': result['total_vendors'],
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=False, methods=['post'], url_path='inspect-xlsx', parser_classes=[MultiPartParser, FormParser])
    def inspect_xlsx(self, request):
        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            return Response({'detail': 'No Excel (.xlsx) file provided.'}, status=status.HTTP_400_BAD_REQUEST)
        if not uploaded_file.name.lower().endswith('.xlsx'):
            return Response({'detail': 'Only .xlsx files are accepted.'}, status=status.HTTP_400_BAD_REQUEST)

        org = Organization.get_settings()
        max_bytes = org.max_upload_size_mb * 1024 * 1024
        if uploaded_file.size > max_bytes:
            return Response(
                {'detail': f'File exceeds maximum allowed size of {org.max_upload_size_mb} MB.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            sheets = inspect_xlsx_workbook(uploaded_file, fallback_year=timezone.now().year)
        except Exception as exc:
            return Response({'detail': f'Could not read Excel workbook: {exc}'}, status=status.HTTP_400_BAD_REQUEST)

        return Response({
            'filename': uploaded_file.name,
            'file_size': uploaded_file.size,
            'sheets': sheets,
        })

    @action(detail=False, methods=['post'], url_path='import-xlsx', parser_classes=[MultiPartParser, FormParser])
    def import_xlsx(self, request):
        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            return Response({'detail': 'No Excel (.xlsx) file provided.'}, status=status.HTTP_400_BAD_REQUEST)
        if not uploaded_file.name.lower().endswith('.xlsx'):
            return Response({'detail': 'Only .xlsx files are accepted.'}, status=status.HTTP_400_BAD_REQUEST)

        raw_mappings = request.data.get('mappings')
        if not raw_mappings:
            return Response({'detail': 'Sheet mappings are required.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            mappings = json.loads(raw_mappings) if isinstance(raw_mappings, str) else raw_mappings
        except (TypeError, ValueError):
            return Response({'detail': 'Invalid JSON in mappings.'}, status=status.HTTP_400_BAD_REQUEST)

        selected_mappings = [m for m in mappings if m.get('selected', True)]
        if not selected_mappings:
            return Response({'detail': 'Select at least one sheet to import.'}, status=status.HTTP_400_BAD_REQUEST)

        uploaded_file.seek(0)
        try:
            wb = openpyxl.load_workbook(uploaded_file, data_only=True, read_only=True)
        except Exception as exc:
            return Response({'detail': f'Could not read Excel workbook: {exc}'}, status=status.HTTP_400_BAD_REQUEST)

        results = []
        total_tx = 0
        total_vendors_sum = 0
        try:
            for item in selected_mappings:
                sheet_name = item.get('sheet_name')
                if sheet_name not in wb.sheetnames:
                    results.append({
                        'sheet_name': sheet_name,
                        'status': 'failed',
                        'error': 'Sheet not found in workbook.',
                    })
                    continue

                try:
                    r_month = int(item.get('reporting_month'))
                    r_year = int(item.get('reporting_year'))
                    if not (1 <= r_month <= 12):
                        raise ValueError('Month must be 1-12.')
                except (TypeError, ValueError) as exc:
                    results.append({
                        'sheet_name': sheet_name,
                        'status': 'failed',
                        'error': f'Invalid month/year mapping: {exc}',
                    })
                    continue

                csv_bytes = sheet_to_csv_bytes(wb[sheet_name])
                now = timezone.now()
                safe_sheet = ''.join(c if c.isalnum() else '_' for c in sheet_name)[:30]
                batch = CertificateBatch.objects.create(
                    batch_reference=f"XLSX-{r_year}-{r_month:02d}-{now.strftime('%H%M%S-%f')}",
                    reporting_month=r_month,
                    reporting_year=r_year,
                    financial_year=f"{r_year}-{r_year + 1}",
                    original_filename=f"{uploaded_file.name}::{sheet_name}",
                    file_size=len(csv_bytes),
                    uploaded_by=request.user,
                    status=CertificateBatch.STATUS_UPLOADED,
                )
                batch.original_file.save(f"{safe_sheet}.csv", ContentFile(csv_bytes), save=True)

                validation = validate_batch_csv(batch, user=request.user, request=request)
                if not validation.get('is_valid'):
                    errs = BatchValidationErrorSerializer(batch.validation_errors.all()[:10], many=True).data
                    results.append({
                        'sheet_name': sheet_name,
                        'reporting_month': r_month,
                        'reporting_year': r_year,
                        'status': 'failed',
                        'error': 'Validation failed.',
                        'validation_errors': errs,
                    })
                    continue

                proc = process_batch_csv(batch, user=request.user, request=request)
                total_tx += proc['total_transactions']
                total_vendors_sum += proc['total_vendors']
                results.append({
                    'sheet_name': sheet_name,
                    'reporting_month': r_month,
                    'reporting_year': r_year,
                    'status': 'imported',
                    'total_transactions': proc['total_transactions'],
                    'total_vendors': proc['total_vendors'],
                })
        finally:
            wb.close()

        return Response({
            'detail': 'Excel import completed.',
            'total_transactions': total_tx,
            'total_vendors_processed': total_vendors_sum,
            'results': results,
        }, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['post'], url_path='upload-vendors', parser_classes=[MultiPartParser, FormParser])
    def upload_vendors(self, request):
        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            return Response({'detail': 'No file provided.'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            rows = parse_vendor_master_rows(uploaded_file, uploaded_file.name)
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        created_count = 0
        updated_count = 0
        with transaction.atomic():
            for row in rows:
                norm_name = normalize_vendor_name(row['vendor_name'])
                vendor = Vendor.objects.filter(normalized_name=norm_name).first()
                if vendor:
                    for field in ('address', 'tax_id', 'bin_id', 'phone', 'account_number', 'bank_name', 'branch_name', 'routing_number', 'account_name'):
                        if row.get(field):
                            setattr(vendor, field, row[field])
                    vendor.save()
                    updated_count += 1
                else:
                    Vendor.objects.create(
                        vendor_name=norm_name,
                        address=row.get('address', ''),
                        tax_id=row.get('tax_id', ''),
                        bin_id=row.get('bin_id', ''),
                        phone=row.get('phone', ''),
                        account_number=row.get('account_number', ''),
                        bank_name=row.get('bank_name', ''),
                        branch_name=row.get('branch_name', ''),
                        routing_number=row.get('routing_number', ''),
                        account_name=row.get('account_name', ''),
                    )
                    created_count += 1

        log_audit_event(
            user=request.user,
            action='upload_vendors',
            module='vendors',
            object_type='Vendor',
            description=f"Uploaded vendor master '{uploaded_file.name}': {created_count} created, {updated_count} updated.",
            request=request,
        )
        return Response({
            'detail': f'Processed {created_count + updated_count} vendors ({created_count} created, {updated_count} updated).',
            'created': created_count,
            'updated': updated_count,
        }, status=status.HTTP_201_CREATED)
