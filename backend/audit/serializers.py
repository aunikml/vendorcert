from rest_framework import serializers
from .models import AuditLog


class AuditLogSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True, default='system')
    user_full_name = serializers.CharField(source='user.full_name', read_only=True, default='System')

    class Meta:
        model = AuditLog
        fields = [
            'id',
            'user',
            'username',
            'user_full_name',
            'action',
            'module',
            'object_type',
            'object_id',
            'description',
            'ip_address',
            'metadata',
            'timestamp',
        ]
        read_only_fields = fields
