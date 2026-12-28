from datetime import date
from decimal import Decimal
from django.core.management.base import BaseCommand
from django.core.management import call_command
from django.utils import timezone

from accounts.models import User, Role
from vendors.models import Vendor
from imports.models import CertificateBatch
from aggregation.models import VendorTransaction
from certificates.models import IssuedCertificate
from certificates.services import calculate_vendor_period_totals
from S3_TDS.models import TreasuryChallan, S3TDSCertificate
from S3_TDS.services import get_vendor_tds_summary
from audit.services import log_audit_event


DEMO_USERS = [
    ('admin', 'admin@fincert.local', 'System Super Admin', 'Super Administrator', 'Admin@12345', True),
    ('operator', 'operator@fincert.local', 'Data Entry Operator', 'Data Entry Operator', 'Operator@12345', False),
    ('reviewer', 'reviewer@fincert.local', 'Batch Reviewer', 'Reviewer / Approver', 'Reviewer@12345', False),
    ('auditor', 'auditor@fincert.local', 'Internal Auditor', 'Auditor', 'Auditor@12345', False),
]

DEMO_VENDORS = [
    ('Apex Logistics Ltd', 'TIN-10045821', 'BIN-000100458-0101', 'billing@apexlogistics.example', '+1-555-0101', '120 Harbor Blvd, Suite 400'),
    ('Vertex Office Solutions', 'TIN-20091234', 'BIN-000200912-0102', 'accounts@vertexoffice.example', '+1-555-0102', '45 Commerce Park'),
    ('Delta IT Services', 'TIN-30077412', 'BIN-000300774-0103', 'finance@deltait.example', '+1-555-0103', '880 Tech Way, Floor 3'),
    ('Metro Security Corp', 'TIN-40055319', 'BIN-000400553-0104', 'ar@metrosecurity.example', '+1-555-0104', '15 Civic Center Plaza'),
    ('Prime Stationery & Print', 'TIN-50066210', 'BIN-000500662-0105', 'sales@primestationery.example', '+1-555-0105', '210 Market Street'),
    ('GreenLine Courier Services', 'TIN-60088145', 'BIN-000600881-0106', 'dispatch@greenline.example', '+1-555-0106', '74 Industrial Ave'),
    ('Horizon Facility Management', 'TIN-70033908', 'BIN-000700339-0107', 'invoices@horizonfm.example', '+1-555-0107', '305 Oakridge Tower'),
    ('Summit Engineering Works', 'TIN-80019472', 'BIN-000800194-0108', 'billing@summiteng.example', '+1-555-0108', '990 Foundry Road'),
]


class Command(BaseCommand):
    help = 'Seed demo users, vendors with BIN IDs, transactions, and sample certificates for testing.'

    def handle(self, *args, **options):
        call_command('seed_rbac')

        roles = {r.name: r for r in Role.objects.all()}
        admin_user = None

        for username, email, full_name, role_name, password, is_super in DEMO_USERS:
            user, created = User.objects.get_or_create(
                username=username,
                defaults={
                    'email': email,
                    'full_name': full_name,
                    'role': roles.get(role_name),
                    'is_staff': is_super,
                    'is_superuser': is_super,
                    'is_active': True,
                },
            )
            if created:
                user.set_password(password)
                user.save()
                user.sync_role_group()
                self.stdout.write(self.style.SUCCESS(f"Created demo user '{username}' ({role_name})"))
            if username == 'admin':
                admin_user = user

        created_vendors = []
        for name, tax_id, bin_id, email, phone, address in DEMO_VENDORS:
            vendor, created = Vendor.objects.get_or_create(
                normalized_name=name,
                defaults={
                    'vendor_name': name,
                    'tax_id': tax_id,
                    'bin_id': bin_id,
                    'email': email,
                    'phone': phone,
                    'address': address,
                    'status': Vendor.STATUS_ACTIVE,
                },
            )
            if not created and not vendor.bin_id:
                vendor.bin_id = bin_id
                vendor.save(update_fields=['bin_id'])
            created_vendors.append(vendor)
            if created:
                self.stdout.write(self.style.SUCCESS(f"Created vendor '{vendor.vendor_code} - {vendor.vendor_name}'"))

        # Seed sample VendorTransaction records across 2026 so DB-driven certificates have real VAT/TAX/amounts
        seed_batch, _ = CertificateBatch.objects.get_or_create(
            batch_reference='SEED-2026-LEDGER',
            defaults={
                'reporting_month': 12,
                'reporting_year': 2026,
                'financial_year': '2026-2027',
                'uploaded_by': admin_user,
                'status': CertificateBatch.STATUS_APPROVED,
            },
        )

        if not VendorTransaction.objects.filter(batch=seed_batch).exists():
            sample_txs = [
                # Apex Logistics (months 10, 11, 12)
                (created_vendors[0], 'Freight & Haulage Oct', date(2026, 10, 15), '10000.00', '1500.00', '500.00', '8000.00', '8000.00', 1),
                (created_vendors[0], 'Freight & Haulage Nov', date(2026, 11, 18), '12000.00', '1800.00', '600.00', '9600.00', '9600.00', 2),
                (created_vendors[0], 'Freight & Haulage Dec', date(2026, 12, 12), '25000.00', '3750.00', '1250.00', '20000.00', '20000.00', 3),
                # Vertex Office Solutions (Q4: Oct, Nov, Dec)
                (created_vendors[1], 'Office Equipment Oct', date(2026, 10, 20), '16000.00', '2400.00', '800.00', '12800.00', '12800.00', 4),
                (created_vendors[1], 'Printer Supplies Nov', date(2026, 11, 22), '12000.00', '1800.00', '600.00', '9600.00', '9600.00', 5),
                (created_vendors[1], 'Workstation Furniture Dec', date(2026, 12, 19), '20000.00', '3000.00', '1000.00', '16000.00', '16000.00', 6),
                # Delta IT Services (H2: Jul, Sep, Dec)
                (created_vendors[2], 'Cloud Hosting Jul', date(2026, 7, 10), '40000.00', '6000.00', '2000.00', '32000.00', '32000.00', 7),
                (created_vendors[2], 'Security Audit Sep', date(2026, 9, 14), '35000.00', '5250.00', '1750.00', '28000.00', '28000.00', 8),
                (created_vendors[2], 'Annual Support Dec', date(2026, 12, 21), '45000.00', '6750.00', '2250.00', '36000.00', '36000.00', 9),
                # Metro Security Corp (Nov & Dec)
                (created_vendors[3], 'Site Security Nov', date(2026, 11, 28), '15000.00', '2250.00', '750.00', '12000.00', '12000.00', 10),
                (created_vendors[3], 'Site Security Dec', date(2026, 12, 26), '15000.00', '2250.00', '750.00', '12000.00', '12000.00', 11),
                # Prime Stationery (H1 & Q2)
                (created_vendors[4], 'Printing Batch Apr', date(2026, 4, 12), '8000.00', '1200.00', '400.00', '6400.00', '6400.00', 12),
                (created_vendors[4], 'Printing Batch Jun', date(2026, 6, 15), '9500.00', '1425.00', '475.00', '7600.00', '7600.00', 13),
            ]
            VendorTransaction.objects.bulk_create([
                VendorTransaction(
                    batch=seed_batch,
                    vendor=v,
                    items=items,
                    payment_date=p_date,
                    total_bill_amount=Decimal(bill),
                    net_bill_without_toll=Decimal(bill),
                    vat_percentage=Decimal('15.00'),
                    vat_amount=Decimal(vat),
                    tax_percentage=Decimal('5.00'),
                    tax_amount=Decimal(tax),
                    net_amount=Decimal(net),
                    net_payment_by_bank=Decimal(bank),
                    source_row_number=row_no,
                )
                for v, items, p_date, bill, vat, tax, net, bank, row_no in sample_txs
            ])
            self.stdout.write(self.style.SUCCESS(f"Seeded {len(sample_txs)} sample vendor transactions."))

        sample_certs = [
            (created_vendors[0], IssuedCertificate.PERIOD_MONTHLY, 2026, 12, '2026-2027', 'December monthly logistics retainer'),
            (created_vendors[1], IssuedCertificate.PERIOD_QUARTERLY, 2026, 4, '2026-2027', 'Q4 office supplies and equipment'),
            (created_vendors[2], IssuedCertificate.PERIOD_HALF_YEARLY, 2026, 2, '2026-2027', 'H2 managed IT infrastructure support'),
            (created_vendors[3], IssuedCertificate.PERIOD_MONTHLY, 2026, 11, '2026-2027', 'November security services'),
        ]

        for vendor, p_type, year, p_val, fy, remarks in sample_certs:
            if not IssuedCertificate.objects.filter(
                vendor=vendor, period_type=p_type, reporting_year=year, period_value=p_val
            ).exists():
                totals = calculate_vendor_period_totals(vendor, p_type, year, p_val)
                cert = IssuedCertificate.objects.create(
                    vendor=vendor,
                    period_type=p_type,
                    reporting_year=year,
                    period_value=p_val,
                    financial_year=fy,
                    total_bill_amount=totals['total_bill_amount'],
                    total_vat=totals['total_vat'],
                    total_tax=totals['total_tax'],
                    total_net_amount=totals['total_net_amount'],
                    total_net_payment_by_bank=totals['total_net_payment_by_bank'],
                    remarks=remarks,
                    issued_by=admin_user,
                    issued_at=timezone.now(),
                )
                log_audit_event(
                    user=admin_user,
                    action='create_certificate',
                    module='certificates',
                    object_type='IssuedCertificate',
                    object_id=cert.id,
                    description=f"Seeded {cert.get_period_type_display()} certificate {cert.certificate_number} for {vendor.vendor_name}.",
                )
                self.stdout.write(self.style.SUCCESS(f"Created certificate '{cert.certificate_number}'"))

        challan, _ = TreasuryChallan.objects.get_or_create(
            challan_number='2627-0034884742',
            defaults={
                'challan_date': date(2026, 12, 10),
                'bank_name': 'BRAC',
                'challan_amount': Decimal('246576.00'),
                'remarks': 'Deposited Duly',
            },
        )
        if not S3TDSCertificate.objects.filter(vendor=created_vendors[0], period_type='quarterly', reporting_year=2026, period_value=4).exists():
            s3_sum = get_vendor_tds_summary(created_vendors[0], 'quarterly', 2026, 4)
            S3TDSCertificate.objects.create(
                vendor=created_vendors[0],
                period_type='quarterly',
                reporting_year=2026,
                period_value=4,
                period_from=s3_sum['period_from'],
                period_to=s3_sum['period_to'],
                section_code='U/S - 90',
                challan=challan,
                total_amount_paid=s3_sum['total_amount_paid'],
                total_tax_deducted=s3_sum['total_tax_deducted'],
                amount_in_words=s3_sum['amount_in_words'],
                withholder_id='198063648585',
                signatory_contact='02-58812791, 01759325385',
                issued_by=admin_user,
            )

        self.stdout.write(self.style.SUCCESS('Demo data seeding complete.'))
