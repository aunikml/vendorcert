import csv
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import viewsets, status, filters
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.parsers import MultiPartParser, FormParser, JSONParser
from django_filters.rest_framework import DjangoFilterBackend

from accounts.permissions import HasDjangoPermission
from audit.services import log_audit_event
from organizations.models import Organization
from .models import CertificateBatch, BatchValidationError
from .serializers import (
    CertificateBatchSerializer,
    BatchValidationErrorSerializer,
    ProcessingLogSerializer,
)
from .services import validate_batch_csv, process_batch_csv, sanitize_csv_cell


class CertificateBatchViewSet(viewsets.ModelViewSet):
    queryset = CertificateBatch.objects.select_related(
        'uploaded_by', 'approved_by', 'rejected_by'
    ).all()
    serializer_class = CertificateBatchSerializer
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    permission_classes = [HasDjangoPermission]
    permission_map = {
        'list': 'imports.view_certificatebatch',
        'retrieve': 'imports.view_certificatebatch',
        'create': 'imports.add_certificatebatch',
        'update': 'imports.change_certificatebatch',
        'partial_update': 'imports.change_certificatebatch',
        'destroy': 'imports.delete_certificatebatch',
        'upload': 'imports.upload_certificatebatch',
        'validate': 'imports.upload_certificatebatch',
        'process': 'imports.process_certificatebatch',
        'approve': 'imports.approve_certificatebatch',
        'reject': 'imports.reject_certificatebatch',
        'validation_errors': 'imports.view_certificatebatch',
        'export_validation_errors': 'imports.view_certificatebatch',
        'logs': 'imports.view_certificatebatch',
    }
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['status', 'reporting_month', 'reporting_year', 'financial_year']
    search_fields = ['batch_reference', 'original_filename', 'financial_year']
    ordering_fields = ['created_at', 'reporting_year', 'reporting_month', 'status']
    ordering = ['-created_at']

    def perform_create(self, serializer):
        batch = serializer.save(uploaded_by=self.request.user)
        log_audit_event(
            user=self.request.user,
            action='create_batch',
            module='imports',
            object_type='CertificateBatch',
            object_id=batch.id,
            description=f"Created monthly batch {batch.batch_reference} ({batch.reporting_month:02d}/{batch.reporting_year}).",
            request=self.request,
        )

    @action(detail=True, methods=['post'], parser_classes=[MultiPartParser, FormParser])
    def upload(self, request, pk=None):
        batch = self.get_object()
        uploaded_file = request.FILES.get('file')
        if not uploaded_file:
            return Response({'detail': 'No file provided.'}, status=status.HTTP_400_BAD_REQUEST)

        if not uploaded_file.name.lower().endswith('.csv'):
            return Response({'detail': 'Only CSV files are accepted.'}, status=status.HTTP_400_BAD_REQUEST)

        org = Organization.get_settings()
        max_bytes = org.max_upload_size_mb * 1024 * 1024
        if uploaded_file.size > max_bytes:
            return Response(
                {'detail': f'File exceeds maximum allowed size of {org.max_upload_size_mb} MB.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        batch.original_file = uploaded_file
        batch.original_filename = uploaded_file.name
        batch.file_size = uploaded_file.size
        batch.uploaded_by = request.user
        batch.status = CertificateBatch.STATUS_UPLOADED
        batch.save()

        log_audit_event(
            user=request.user,
            action='upload_csv',
            module='imports',
            object_type='CertificateBatch',
            object_id=batch.id,
            description=f"Uploaded CSV '{uploaded_file.name}' ({uploaded_file.size} bytes) to batch {batch.batch_reference}.",
            request=request,
        )

        validation_summary = validate_batch_csv(batch, user=request.user, request=request)
        batch.refresh_from_db()
        return Response({
            'batch': CertificateBatchSerializer(batch).data,
            'validation': validation_summary,
        })

    @action(detail=True, methods=['post'])
    def validate(self, request, pk=None):
        batch = self.get_object()
        try:
            summary = validate_batch_csv(batch, user=request.user, request=request)
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        batch.refresh_from_db()
        return Response({
            'batch': CertificateBatchSerializer(batch).data,
            'validation': summary,
        })

    @action(detail=True, methods=['post'])
    def process(self, request, pk=None):
        batch = self.get_object()
        try:
            result = process_batch_csv(batch, user=request.user, request=request)
        except ValueError as exc:
            return Response({'detail': str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        batch.refresh_from_db()
        return Response({
            'batch': CertificateBatchSerializer(batch).data,
            'result': result,
        })

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        batch = self.get_object()
        if batch.status != CertificateBatch.STATUS_READY_FOR_REVIEW:
            return Response(
                {'detail': f"Only batches in 'Ready for Review' status can be approved (current: {batch.status})."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        org = Organization.get_settings()
        if org.segregation_of_duties_enabled and batch.uploaded_by_id == request.user.id:
            return Response(
                {'detail': 'Segregation of duties policy prevents approving your own uploaded batch.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        batch.status = CertificateBatch.STATUS_APPROVED
        batch.approved_by = request.user
        batch.approved_at = timezone.now()
        batch.save(update_fields=['status', 'approved_by', 'approved_at'])

        log_audit_event(
            user=request.user,
            action='approve_batch',
            module='imports',
            object_type='CertificateBatch',
            object_id=batch.id,
            description=f"Approved batch {batch.batch_reference}.",
            request=request,
        )
        return Response(CertificateBatchSerializer(batch).data)

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        batch = self.get_object()
        if batch.status not in (CertificateBatch.STATUS_READY_FOR_REVIEW, CertificateBatch.STATUS_UPLOADED):
            return Response(
                {'detail': f"Batch in '{batch.status}' status cannot be rejected."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        reason = (request.data.get('reason') or '').strip()
        if not reason:
            return Response({'detail': 'Rejection reason is required.'}, status=status.HTTP_400_BAD_REQUEST)

        batch.status = CertificateBatch.STATUS_REJECTED
        batch.rejection_reason = reason
        batch.rejected_by = request.user
        batch.rejected_at = timezone.now()
        batch.save(update_fields=['status', 'rejection_reason', 'rejected_by', 'rejected_at'])

        log_audit_event(
            user=request.user,
            action='reject_batch',
            module='imports',
            object_type='CertificateBatch',
            object_id=batch.id,
            description=f"Rejected batch {batch.batch_reference}: {reason}",
            request=request,
            metadata={'reason': reason},
        )
        return Response(CertificateBatchSerializer(batch).data)

    @action(detail=True, methods=['get'], url_path='validation-errors')
    def validation_errors(self, request, pk=None):
        batch = self.get_object()
        errors = batch.validation_errors.all()
        page = self.paginate_queryset(errors)
        if page is not None:
            serializer = BatchValidationErrorSerializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        return Response(BatchValidationErrorSerializer(errors, many=True).data)

    @action(detail=True, methods=['get'], url_path='validation-errors/export')
    def export_validation_errors(self, request, pk=None):
        batch = self.get_object()
        response = HttpResponse(content_type='text/csv')
        response['Content-Disposition'] = f'attachment; filename="{batch.batch_reference}_validation_errors.csv"'
        writer = csv.writer(response)
        writer.writerow(['Row Number', 'Column Name', 'Error Code', 'Error Message', 'Raw Value'])
        for err in batch.validation_errors.all():
            writer.writerow([
                err.row_number,
                sanitize_csv_cell(err.column_name),
                sanitize_csv_cell(err.error_code),
                sanitize_csv_cell(err.error_message),
                sanitize_csv_cell(err.raw_value),
            ])
        return response

    @action(detail=True, methods=['get'])
    def logs(self, request, pk=None):
        batch = self.get_object()
        logs = batch.processing_logs.select_related('created_by').all()
        return Response(ProcessingLogSerializer(logs, many=True).data)
