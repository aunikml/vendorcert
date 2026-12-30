from datetime import date
from decimal import Decimal
import pytest
from django.core.management import call_command
from rest_framework.test import APIClient
from accounts.models import User, Role
from vendors.models import Vendor
from imports.models import CertificateBatch
from aggregation.models import VendorTransaction
from S3_TDS.models import TreasuryChallan


@pytest.mark.django_db
def test_s3_tds_preview_create_and_download_pdf():
    call_command('seed_rbac')
    role = Role.objects.get(name='Administrator')
    user = User.objects.create_user(
        username='tds_admin',
        email='tds_admin@example.com',
        full_name='TDS Admin',
        password='StrongPassword123!',
        role=role,
    )
    vendor = Vendor.objects.create(
        vendor_name='California Fried Chicken & Pastry Shop',
        address='H-04, Sheikh Kamal Sarani Road-16, Dhanmondi, Dhaka',
        tax_id='135062587097',
        bin_id='BIN-135062587-0101',
    )
    batch = CertificateBatch.objects.create(
        reporting_month=11,
        reporting_year=2026,
        financial_year='2026-2027',
        uploaded_by=user,
    )
    VendorTransaction.objects.create(
        batch=batch,
        vendor=vendor,
        items='Food item Supply',
        payment_date=date(2026, 11, 26),
        total_bill_amount=Decimal('432900.00'),
        tax_percentage=Decimal('2.00'),
        tax_amount=Decimal('8246.00'),
        net_amount=Decimal('424654.00'),
        net_payment_by_bank=Decimal('424654.00'),
        source_row_number=1,
    )
    VendorTransaction.objects.create(
        batch=batch,
        vendor=vendor,
        items='Food item Supply',
        payment_date=date(2026, 11, 26),
        total_bill_amount=Decimal('484650.00'),
        tax_percentage=Decimal('2.00'),
        tax_amount=Decimal('9231.00'),
        net_amount=Decimal('475419.00'),
        net_payment_by_bank=Decimal('475419.00'),
        source_row_number=2,
    )
    VendorTransaction.objects.create(
        batch=batch,
        vendor=vendor,
        items='Food item Supply',
        payment_date=date(2026, 11, 26),
        total_bill_amount=Decimal('63221.00'),
        tax_percentage=Decimal('2.00'),
        tax_amount=Decimal('1204.00'),
        net_amount=Decimal('62017.00'),
        net_payment_by_bank=Decimal('62017.00'),
        source_row_number=3,
    )
    challan = TreasuryChallan.objects.create(
        challan_number='2627-0034884742',
        challan_date=date(2026, 12, 10),
        bank_name='BRAC',
        challan_amount=Decimal('246576.00'),
    )

    client = APIClient()
    login = client.post('/api/auth/login/', {'username': 'tds_admin', 'password': 'StrongPassword123!'}, format='json')
    assert login.status_code == 200
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    prev = client.get(f'/api/s3-tds/certificates/preview/?vendor={vendor.id}&period_type=monthly&reporting_year=2026&period_value=11')
    assert prev.status_code == 200
    assert prev.data['total_tax_deducted'] == '18681.00'
    assert prev.data['amount_in_words'] == 'Eighteen Thousand Six Hundred Eighty One only'

    prev_cert_pdf = client.get(f'/api/s3-tds/certificates/preview-pdf/?vendor={vendor.id}&period_type=monthly&reporting_year=2026&period_value=11')
    assert prev_cert_pdf.status_code == 200
    assert prev_cert_pdf.content.startswith(b'%PDF')

    created = client.post('/api/s3-tds/certificates/', {
        'vendor': vendor.id,
        'period_type': 'monthly',
        'reporting_year': 2026,
        'period_value': 11,
        'section_code': 'U/S - 90',
        'challan': challan.id,
    }, format='json')
    assert created.status_code == 201
    assert created.data['total_tax_deducted'] == '18681.00'
    assert created.data['serial_no'].startswith('BIED/TDSC/202611')

    pdf_resp = client.get(f"/api/s3-tds/certificates/{created.data['id']}/download/")
    assert pdf_resp.status_code == 200
    assert pdf_resp['Content-Type'] == 'application/pdf'
    assert pdf_resp.content.startswith(b'%PDF')

    # Template get, patch, and preview PDF
    tpl_resp = client.get('/api/s3-tds/template/')
    assert tpl_resp.status_code == 200
    patch_resp = client.patch('/api/s3-tds/template/', {
        'header_title': 'Schedule 3 (Custom)',
        'field_mapping': {'amount_paid': 'net_payment_by_bank', 'payee_tin': 'bin_id'},
    }, format='json')
    assert patch_resp.status_code == 200
    assert patch_resp.data['header_title'] == 'Schedule 3 (Custom)'
    assert patch_resp.data['resolved_field_mapping']['amount_paid'] == 'net_payment_by_bank'
    assert patch_resp.data['resolved_field_mapping']['payee_tin'] == 'bin_id'
    prev_pdf = client.get('/api/s3-tds/template/preview-pdf/')
    assert prev_pdf.status_code == 200
    assert prev_pdf.content.startswith(b'%PDF')
