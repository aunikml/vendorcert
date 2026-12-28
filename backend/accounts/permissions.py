from rest_framework.permissions import BasePermission


class HasDjangoPermission(BasePermission):
    """
    Enforces Django model/custom permissions on DRF views and viewsets.
    Supports either `view.required_permission` (str or list/tuple) or
    `view.permission_map` keyed by DRF action name.
    """

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated or not user.is_active:
            return False
        if user.is_superuser:
            return True

        required = None
        permission_map = getattr(view, 'permission_map', None)
        action = getattr(view, 'action', None)
        if permission_map and action in permission_map:
            required = permission_map[action]
        elif hasattr(view, 'required_permission'):
            required = view.required_permission

        if not required:
            return True

        if isinstance(required, str):
            return user.has_perm(required)
        return any(user.has_perm(perm) for perm in required)
