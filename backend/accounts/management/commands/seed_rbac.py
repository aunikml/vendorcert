from django.core.management.base import BaseCommand
from django.contrib.auth.models import Permission
from accounts.models import Role
from organizations.models import Organization

ROLE_DEFINITIONS = {
    'Super Administrator': {
        'description': 'Full system access including user/role management, system settings, batch processing, approval, and audit logs.',
        'permissions': '__ALL__',
    },
    'Administrator': {
        'description': 'Manage vendors, create monthly batches, upload/validate/process CSV files, review aggregations, and approve batches.',
        'permissions': [
            'vendors.view_vendor', 'vendors.add_vendor', 'vendors.change_vendor',
            'imports.view_certificatebatch', 'imports.add_certificatebatch', 'imports.change_certificatebatch',
            'imports.upload_certificatebatch', 'imports.process_certificatebatch',
            'imports.approve_certificatebatch', 'imports.reject_certificatebatch',
            'imports.view_batchvalidationerror', 'imports.view_processinglog',
            'aggregation.view_vendoraggregation', 'aggregation.view_vendortransaction',
            'certificates.view_issuedcertificate', 'certificates.add_issuedcertificate', 'certificates.change_issuedcertificate',
            'S3_TDS.view_s3tdscertificate', 'S3_TDS.add_s3tdscertificate', 'S3_TDS.change_s3tdscertificate',
            'S3_TDS.view_treasurychallan', 'S3_TDS.add_treasurychallan',
            'S3_TDS.view_schedule3template', 'S3_TDS.change_schedule3template',
            'vds_certificate.view_vdscertificate', 'vds_certificate.add_vdscertificate', 'vds_certificate.change_vdscertificate',
            'vds_certificate.view_vdstemplate', 'vds_certificate.change_vdstemplate',
            'organizations.view_organization', 'organizations.view_department',
            'audit.view_auditlog',
        ],
    },
    'Data Entry Operator': {
        'description': 'Create monthly batches, upload CSV files, view validation reports, and review vendor aggregations.',
        'permissions': [
            'vendors.view_vendor',
            'imports.view_certificatebatch', 'imports.add_certificatebatch', 'imports.change_certificatebatch',
            'imports.upload_certificatebatch', 'imports.process_certificatebatch',
            'imports.view_batchvalidationerror', 'imports.view_processinglog',
            'aggregation.view_vendoraggregation', 'aggregation.view_vendortransaction',
            'certificates.view_issuedcertificate', 'certificates.add_issuedcertificate',
            'S3_TDS.view_s3tdscertificate', 'S3_TDS.add_s3tdscertificate',
            'S3_TDS.view_treasurychallan', 'S3_TDS.add_treasurychallan',
            'vds_certificate.view_vdscertificate', 'vds_certificate.add_vdscertificate',
            'organizations.view_organization',
        ],
    },
    'Reviewer / Approver': {
        'description': 'View uploaded batches, inspect vendor aggregations and transactions, and approve or reject batches.',
        'permissions': [
            'vendors.view_vendor',
            'imports.view_certificatebatch',
            'imports.approve_certificatebatch', 'imports.reject_certificatebatch',
            'imports.view_batchvalidationerror', 'imports.view_processinglog',
            'aggregation.view_vendoraggregation', 'aggregation.view_vendortransaction',
            'certificates.view_issuedcertificate', 'certificates.change_issuedcertificate',
            'S3_TDS.view_s3tdscertificate', 'S3_TDS.view_treasurychallan',
            'vds_certificate.view_vdscertificate',
            'organizations.view_organization',
        ],
    },
    'Auditor': {
        'description': 'Read-only access to batches, transactions, aggregations, vendors, and audit logs.',
        'permissions': [
            'vendors.view_vendor',
            'imports.view_certificatebatch', 'imports.view_batchvalidationerror', 'imports.view_processinglog',
            'aggregation.view_vendoraggregation', 'aggregation.view_vendortransaction',
            'certificates.view_issuedcertificate',
            'S3_TDS.view_s3tdscertificate', 'S3_TDS.view_treasurychallan',
            'vds_certificate.view_vdscertificate',
            'organizations.view_organization',
            'audit.view_auditlog',
        ],
    },
}


class Command(BaseCommand):
    help = 'Seed initial RBAC roles, Django permissions, and default Organization settings.'

    def handle(self, *args, **options):
        allowed_apps = ['accounts', 'organizations', 'vendors', 'imports', 'aggregation', 'certificates', 'S3_TDS', 'vds_certificate', 'audit']
        all_perms = list(
            Permission.objects.select_related('content_type').filter(
                content_type__app_label__in=allowed_apps
            )
        )
        perm_by_code = {f"{p.content_type.app_label}.{p.codename}": p for p in all_perms}

        for role_name, cfg in ROLE_DEFINITIONS.items():
            role, created = Role.objects.get_or_create(
                name=role_name,
                defaults={
                    'description': cfg['description'],
                    'is_system_role': True,
                },
            )
            if not created:
                role.description = cfg['description']
                role.is_system_role = True
                role.save(update_fields=['description', 'is_system_role'])

            if cfg['permissions'] == '__ALL__':
                role.group.permissions.set(all_perms)
            else:
                target_perms = [perm_by_code[code] for code in cfg['permissions'] if code in perm_by_code]
                role.group.permissions.set(target_perms)

            self.stdout.write(
                self.style.SUCCESS(f"Seeded role '{role.name}' ({role.group.permissions.count()} permissions)")
            )

        org = Organization.get_settings()
        self.stdout.write(self.style.SUCCESS(f"Organization settings ready: {org.name}"))
