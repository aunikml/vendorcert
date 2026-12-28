from .models import AuditLog


def get_client_ip(request):
    if not request:
        return None
    x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
    if x_forwarded_for:
        return x_forwarded_for.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR')


def log_audit_event(
    *,
    user=None,
    action: str,
    module: str,
    description: str,
    object_type: str = '',
    object_id: str = '',
    request=None,
    ip_address: str | None = None,
    metadata: dict | None = None,
) -> AuditLog:
    resolved_ip = ip_address or get_client_ip(request)
    resolved_user = user
    if resolved_user is None and request is not None and getattr(request, 'user', None) is not None:
        if request.user.is_authenticated:
            resolved_user = request.user
    return AuditLog.objects.create(
        user=resolved_user,
        action=action,
        module=module,
        object_type=object_type,
        object_id=str(object_id) if object_id is not None else '',
        description=description,
        ip_address=resolved_ip,
        metadata=metadata or {},
    )
