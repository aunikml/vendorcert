from rest_framework import viewsets
from rest_framework.views import APIView
from rest_framework.response import Response
from accounts.permissions import HasDjangoPermission
from audit.services import log_audit_event
from .models import Organization, Department
from .serializers import OrganizationSerializer, DepartmentSerializer


class OrganizationSettingsView(APIView):
    permission_classes = [HasDjangoPermission]

    def get_permissions(self):
        if self.request.method in ('PATCH', 'PUT'):
            self.required_permission = 'organizations.change_organization'
        else:
            self.required_permission = 'organizations.view_organization'
        return super().get_permissions()

    def get(self, request):
        org = Organization.get_settings()
        return Response(OrganizationSerializer(org).data)

    def patch(self, request):
        org = Organization.get_settings()
        serializer = OrganizationSerializer(org, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        log_audit_event(
            user=request.user,
            action='update_system_settings',
            module='organizations',
            object_type='Organization',
            object_id=org.id,
            description=f"Updated organization/system settings for '{org.name}'.",
            request=request,
        )
        return Response(serializer.data)


class DepartmentViewSet(viewsets.ModelViewSet):
    queryset = Department.objects.select_related('organization').all()
    serializer_class = DepartmentSerializer
    permission_classes = [HasDjangoPermission]
    permission_map = {
        'list': 'organizations.view_department',
        'retrieve': 'organizations.view_department',
        'create': 'organizations.add_department',
        'update': 'organizations.change_department',
        'partial_update': 'organizations.change_department',
        'destroy': 'organizations.delete_department',
    }
