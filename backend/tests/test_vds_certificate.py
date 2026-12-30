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
def test_vds_certificate_preview_create_and_download_pdf():
    call_command('seed_rbac')
    role = Role.objects.get(name='Administrator')
    user = User.objects.create_user(
        username='vds_admin',
        email='vds_admin@example.com',
        full_name='VDS Admin',
        password='StrongPassword123!',
        role=role,
    )
    vendor = Vendor.objects.create(
        vendor_name='California Fried Chicken & Pastry Shop',
        bin_id='000522959-0201',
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
        items='Supply 1',
        payment_date=date(2026, 11, 26),
        total_bill_amount=Decimal('432900.00'),
        vat_amount=Decimal('20614.00'),
        source_row_number=1,
    )
    VendorTransaction.objects.create(
        batch=batch,
        vendor=vendor,
        items='Supply 2',
        payment_date=date(2026, 11, 26),
        total_bill_amount=Decimal('484650.00'),
        vat_amount=Decimal('23079.00'),
        source_row_number=2,
    )
    VendorTransaction.objects.create(
        batch=batch,
        vendor=vendor,
        items='Supply 3',
        payment_date=date(2026, 11, 26),
        total_bill_amount=Decimal('63221.00'),
        vat_amount=Decimal('3011.00'),
        source_row_number=3,
    )
    challan = TreasuryChallan.objects.create(
        challan_number='2627-0034884347',
        challan_date=date(2026, 12, 10),
        bank_name='BRAC',
        challan_amount=Decimal('315646.00'),
    )

    client = APIClient()
    login = client.post('/api/auth/login/', {'username': 'vds_admin', 'password': 'StrongPassword123!'}, format='json')
    assert login.status_code == 200
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    prev = client.get(f'/api/vds-certificates/preview/?vendor={vendor.id}&period_type=monthly&reporting_year=2026&period_value=11')
    assert prev.status_code == 200
    assert prev.data['total_supply_amount'] == '980771.00'
    assert prev.data['total_vds_deducted'] == '46704.00'

    prev_cert_pdf = client.get(f'/api/vds-certificates/preview-pdf/?vendor={vendor.id}&period_type=monthly&reporting_year=2026&period_value=11')
    assert prev_cert_pdf.status_code == 200
    assert prev_cert_pdf.content.startswith(b'%PDF')

    created = client.post('/api/vds-certificates/', {
        'vendor': vendor.id,
        'period_type': 'monthly',
        'reporting_year': 2026,
        'period_value': 11,
        'challan': challan.id,
    }, format='json')
    assert created.status_code == 201
    assert created.data['total_vds_deducted'] == '46704.00'
    assert created.data['certificate_no'].startswith('BIED/VDSC/2026/11-')

    pdf_resp = client.get(f"/api/vds-certificates/{created.data['id']}/download/")
    assert pdf_resp.status_code == 200
    assert pdf_resp['Content-Type'] == 'application/pdf'
    assert pdf_resp.content.startswith(b'%PDF')

    # Separate VDS Template API & preview PDF
    tpl_resp = client.get('/api/vds-certificates/template/')
    assert tpl_resp.status_code == 200
    patch_resp = client.patch('/api/vds-certificates/template/', {
        'use_custom_logo_positions': True,
        'center_logo_x_mm': 92.0,
        'center_logo_y_mm': 12.0,
        'field_mapping': {'supply_value': 'net_bill_without_toll', 'vds_deducted': 'exempted_amount'},
    }, format='json')
    assert patch_resp.status_code == 200
    assert patch_resp.data['center_logo_x_mm'] == 92.0
    assert patch_resp.data['resolved_field_mapping']['supply_value'] == 'net_bill_without_toll'
    assert patch_resp.data['resolved_field_mapping']['vds_deducted'] == 'exempted_amount'
    prev_pdf = client.get('/api/vds-certificates/template/preview-pdf/')
    assert prev_pdf.status_code == 200
    assert prev_pdf.content.startswith(b'%PDF')
