from rest_framework import viewsets, filters
from django_filters.rest_framework import DjangoFilterBackend
from accounts.permissions import HasDjangoPermission
from .models import AuditLog
from .serializers import AuditLogSerializer


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AuditLog.objects.select_related('user').all()
    serializer_class = AuditLogSerializer
    permission_classes = [HasDjangoPermission]
    required_permission = 'audit.view_auditlog'
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['module', 'action', 'user', 'object_type']
    search_fields = ['description', 'action', 'module', 'object_id', 'user__username', 'user__full_name']
    ordering_fields = ['timestamp', 'module', 'action']
    ordering = ['-timestamp']
