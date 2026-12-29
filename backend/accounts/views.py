from django.contrib.auth.models import Permission
from django.utils import timezone
from rest_framework import viewsets, status, filters
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated, AllowAny
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from rest_framework_simplejwt.tokens import RefreshToken
from django_filters.rest_framework import DjangoFilterBackend

from audit.services import log_audit_event
from .models import User, Role
from .permissions import HasDjangoPermission
from .serializers import (
    UserSerializer,
    RoleSerializer,
    PermissionSerializer,
    ProfileSerializer,
    ChangePasswordSerializer,
    CustomTokenObtainPairSerializer,
)


class LoginView(TokenObtainPairView):
    permission_classes = [AllowAny]
    serializer_class = CustomTokenObtainPairSerializer

    def post(self, request, *args, **kwargs):
        response = super().post(request, *args, **kwargs)
        if response.status_code == 200:
            username = request.data.get('username', '')
            user = User.objects.filter(username=username).first()
            if user:
                user.last_login = timezone.now()
                user.save(update_fields=['last_login'])
                log_audit_event(
                    user=user,
                    action='login',
                    module='accounts',
                    object_type='User',
                    object_id=user.id,
                    description=f"User '{user.username}' logged in.",
                    request=request,
                )
        return response


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        refresh_token = request.data.get('refresh')
        if refresh_token:
            try:
                token = RefreshToken(refresh_token)
                token.blacklist()
            except Exception:
                pass
        log_audit_event(
            user=request.user,
            action='logout',
            module='accounts',
            object_type='User',
            object_id=request.user.id,
            description=f"User '{request.user.username}' logged out.",
            request=request,
        )
        return Response({'detail': 'Logged out successfully.'}, status=status.HTTP_200_OK)


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = ProfileSerializer(request.user)
        return Response(serializer.data)

    def patch(self, request):
        serializer = ProfileSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        log_audit_event(
            user=request.user,
            action='update_profile',
            module='accounts',
            object_type='User',
            object_id=request.user.id,
            description=f"User '{request.user.username}' updated their profile.",
            request=request,
        )
        return Response(serializer.data)


class ChangePasswordView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        user = request.user
        if not user.check_password(serializer.validated_data['current_password']):
            return Response(
                {'current_password': ['Current password is incorrect.']},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.set_password(serializer.validated_data['new_password'])
        user.save(update_fields=['password'])
        log_audit_event(
            user=user,
            action='change_password',
            module='accounts',
            object_type='User',
            object_id=user.id,
            description=f"User '{user.username}' changed their password.",
            request=request,
        )
        return Response({'detail': 'Password changed successfully.'})


class UserViewSet(viewsets.ModelViewSet):
    queryset = User.objects.select_related('role').all()
    serializer_class = UserSerializer
    permission_classes = [HasDjangoPermission]
    permission_map = {
        'list': 'accounts.view_user',
        'retrieve': 'accounts.view_user',
        'create': 'accounts.add_user',
        'update': 'accounts.change_user',
        'partial_update': 'accounts.change_user',
        'destroy': 'accounts.delete_user',
    }
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['role', 'is_active']
    search_fields = ['username', 'email', 'full_name']
    ordering_fields = ['username', 'date_joined', 'last_login', 'full_name']
    ordering = ['username']

    def perform_create(self, serializer):
        user = serializer.save()
        log_audit_event(
            user=self.request.user,
            action='create_user',
            module='accounts',
            object_type='User',
            object_id=user.id,
            description=f"Created user '{user.username}' with role '{user.role.name if user.role else 'None'}'.",
            request=self.request,
            metadata={'role': user.role.name if user.role else None},
        )

    def perform_update(self, serializer):
        old_role = serializer.instance.role.name if serializer.instance.role else None
        old_active = serializer.instance.is_active
        user = serializer.save()
        new_role = user.role.name if user.role else None
        changes = []
        if old_role != new_role:
            changes.append(f"role: {old_role} -> {new_role}")
        if old_active != user.is_active:
            changes.append(f"is_active: {old_active} -> {user.is_active}")
        detail = f" ({', '.join(changes)})" if changes else ''
        log_audit_event(
            user=self.request.user,
            action='update_user',
            module='accounts',
            object_type='User',
            object_id=user.id,
            description=f"Updated user '{user.username}'{detail}.",
            request=self.request,
            metadata={'old_role': old_role, 'new_role': new_role},
        )


class RoleViewSet(viewsets.ModelViewSet):
    queryset = Role.objects.select_related('group').prefetch_related('group__permissions').all()
    serializer_class = RoleSerializer
    permission_classes = [HasDjangoPermission]
    permission_map = {
        'list': 'accounts.view_role',
        'retrieve': 'accounts.view_role',
        'create': 'accounts.add_role',
        'update': 'accounts.change_role',
        'partial_update': 'accounts.change_role',
        'destroy': 'accounts.delete_role',
    }
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['name', 'description']
    ordering = ['name']

    def perform_create(self, serializer):
        role = serializer.save()
        log_audit_event(
            user=self.request.user,
            action='create_role',
            module='accounts',
            object_type='Role',
            object_id=role.id,
            description=f"Created role '{role.name}'.",
            request=self.request,
        )

    def perform_update(self, serializer):
        role = serializer.save()
        perm_count = role.group.permissions.count() if role.group else 0
        log_audit_event(
            user=self.request.user,
            action='update_role_permissions',
            module='accounts',
            object_type='Role',
            object_id=role.id,
            description=f"Updated role '{role.name}' ({perm_count} permissions).",
            request=self.request,
            metadata={'permission_count': perm_count},
        )


class PermissionListView(APIView):
    permission_classes = [HasDjangoPermission]
    required_permission = 'accounts.view_role'

    def get(self, request):
        allowed_apps = ['accounts', 'organizations', 'vendors', 'imports', 'aggregation', 'certificates', 'S3_TDS', 'vds_certificate', 'audit']
        perms = Permission.objects.select_related('content_type').filter(
            content_type__app_label__in=allowed_apps
        ).order_by('content_type__app_label', 'codename')
        serializer = PermissionSerializer(perms, many=True)
        return Response(serializer.data)
