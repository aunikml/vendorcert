from rest_framework import serializers
from .models import Organization, Department


class OrganizationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        fields = [
            'id',
            'name',
            'code',
            'address',
            'phone',
            'email',
            'tax_id',
            'logo',
            'primary_color',
            'default_financial_year_start_month',
            'segregation_of_duties_enabled',
            'max_upload_size_mb',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at']


class DepartmentSerializer(serializers.ModelSerializer):
    class Meta:
        model = Department
        fields = ['id', 'organization', 'name', 'code', 'is_active', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']
