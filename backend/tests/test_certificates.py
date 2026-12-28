from datetime import date
from decimal import Decimal
import pytest
from django.core.management import call_command
from rest_framework.test import APIClient
from accounts.models import User, Role
from vendors.models import Vendor
from imports.models import CertificateBatch
from aggregation.models import VendorTransaction


@pytest.mark.django_db
def test_create_db_driven_certificates_and_bin_id():
    call_command('seed_rbac')
    role = Role.objects.get(name='Administrator')
    user = User.objects.create_user(
        username='cert_admin',
        email='cert_admin@example.com',
        full_name='Cert Admin',
        password='StrongPassword123!',
        role=role,
    )
    vendor = Vendor.objects.create(
        vendor_name='Apex Logistics Ltd',
        tax_id='TIN-9988',
        bin_id='BIN-000998877-0101',
    )
    batch = CertificateBatch.objects.create(
        reporting_month=12,
        reporting_year=2026,
        financial_year='2026-2027',
        uploaded_by=user,
    )
    VendorTransaction.objects.create(
        batch=batch,
        vendor=vendor,
        items='Service Jan',
        payment_date=date(2026, 1, 15),
        total_bill_amount=Decimal('10000.00'),
        vat_amount=Decimal('1500.00'),
        tax_amount=Decimal('500.00'),
        net_amount=Decimal('8000.00'),
        net_payment_by_bank=Decimal('8000.00'),
        source_row_number=1,
    )
    VendorTransaction.objects.create(
        batch=batch,
        vendor=vendor,
        items='Service Feb',
        payment_date=date(2026, 2, 10),
        total_bill_amount=Decimal('20000.00'),
        vat_amount=Decimal('3000.00'),
        tax_amount=Decimal('1000.00'),
        net_amount=Decimal('16000.00'),
        net_payment_by_bank=Decimal('16000.00'),
        source_row_number=2,
    )

    client = APIClient()
    login = client.post('/api/auth/login/', {'username': 'cert_admin', 'password': 'StrongPassword123!'}, format='json')
    assert login.status_code == 200
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    # Preview endpoint returns DB totals
    prev = client.get(f'/api/certificates/preview/?vendor={vendor.id}&period_type=quarterly&reporting_year=2026&period_value=1')
    assert prev.status_code == 200
    assert prev.data['vendor_bin_id'] == 'BIN-000998877-0101'
    assert prev.data['transaction_count'] == 2
    assert prev.data['total_bill_amount'] == '30000.00'
    assert prev.data['total_vat'] == '4500.00'
    assert prev.data['total_tax'] == '1500.00'

    # Creating certificate ignores any client-supplied amounts and uses DB values
    r_q = client.post('/api/certificates/', {
        'vendor': vendor.id,
        'period_type': 'quarterly',
        'reporting_year': 2026,
        'period_value': 1,
        'financial_year': '2026-2027',
        'total_bill_amount': '1.00',  # must be ignored
    }, format='json')
    assert r_q.status_code == 201
    assert r_q.data['vendor_bin_id'] == 'BIN-000998877-0101'
    assert r_q.data['total_bill_amount'] == '30000.00'
    assert r_q.data['total_vat'] == '4500.00'
    assert r_q.data['total_tax'] == '1500.00'
    assert r_q.data['total_net_payment_by_bank'] == '24000.00'

    # Download PDF
    pdf_resp = client.get(f"/api/certificates/{r_q.data['id']}/download/")
    assert pdf_resp.status_code == 200
    assert pdf_resp['Content-Type'] == 'application/pdf'
    assert pdf_resp.content.startswith(b'%PDF')
