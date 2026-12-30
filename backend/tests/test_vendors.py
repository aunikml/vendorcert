import pytest
from django.core.management import call_command
from rest_framework.test import APIClient
from accounts.models import User, Role
from vendors.models import Vendor


@pytest.mark.django_db
def test_vendor_crud_and_transactions_endpoint():
    call_command('seed_rbac')
    role = Role.objects.get(name='Super Administrator')
    User.objects.create_user(
        username='v_admin',
        email='v_admin@example.com',
        full_name='Vendor Admin',
        password='StrongPassword123!',
        role=role,
        is_superuser=True,
    )
    client = APIClient()
    login = client.post('/api/auth/login/', {'username': 'v_admin', 'password': 'StrongPassword123!'}, format='json')
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")

    # Create
    c_resp = client.post('/api/vendors/', {
        'vendor_name': 'Test CRUD Vendor',
        'bin_id': 'BIN-111222',
        'tax_id': '123456789012',
        'phone': '01713461923',
        'account_number': '1506202222178001',
        'bank_name': 'BRAC Bank PLC',
        'branch_name': 'Dhanmondi 27',
        'routing_number': '060261184',
        'account_name': 'Test CRUD Vendor',
    }, format='json')
    assert c_resp.status_code == 201
    assert c_resp.data['vendor_code'] == '1506202222178001'
    assert c_resp.data['bank_name'] == 'BRAC Bank PLC'
    assert c_resp.data['routing_number'] == '060261184'
    vid = c_resp.data['id']

    # Update
    u_resp = client.patch(f'/api/vendors/{vid}/', {'status': 'inactive'}, format='json')
    assert u_resp.status_code == 200
    assert u_resp.data['status'] == 'inactive'

    # Transactions endpoint with month/year filter & manual POST
    tx_post = client.post(f'/api/vendors/{vid}/transactions/', {
        'items': 'Manual Service Bill',
        'payment_date': '2026-12-15',
        'total_bill_amount': '10000.00',
        'vat_percentage': '15',
        'vat_amount': '1500.00',
        'tax_percentage': '5',
        'tax_amount': '500.00',
    }, format='json')
    assert tx_post.status_code == 201
    assert tx_post.data['net_amount'] == '8000.00'

    tx_id = tx_post.data['id']
    tx_patch = client.patch(f'/api/vendors/{vid}/transactions/{tx_id}/', {
        'items': 'Edited Service Bill',
        'total_bill_amount': '12000.00',
        'vat_amount': '1800.00',
        'tax_amount': '600.00',
        'net_amount': '9600.00',
        'net_payment_by_bank': '9600.00',
    }, format='json')
    assert tx_patch.status_code == 200
    assert tx_patch.data['items'] == 'Edited Service Bill'
    assert tx_patch.data['total_bill_amount'] == '12000.00'
    assert tx_patch.data['net_payment_by_bank'] == '9600.00'

    t_resp = client.get(f'/api/vendors/{vid}/transactions/?year=2026&month=12')
    assert t_resp.status_code == 200
    assert t_resp.data['summary']['transaction_count'] == 1
    assert t_resp.data['summary']['total_bill_amount'] == '12000.00'

    # Delete blocked when transactions exist
    d_blocked = client.delete(f'/api/vendors/{vid}/')
    assert d_blocked.status_code == 400

    # Upload vendor master sheet (.xlsx)
    import io
    import openpyxl
    from django.core.files.uploadedfile import SimpleUploadedFile
    vm_wb = openpyxl.Workbook()
    vm_ws = vm_wb.active
    vm_ws.append(['Sr. No', 'Vendor Name', 'Address', 'TIN', 'BIN', 'Mobile', 'Account Number', 'Bank Name', 'Branch Name', 'Routing Number', 'Account Name'])
    vm_ws.append([1, 'Electro Power Plus', 'Mirpur-12, Dhaka', '124200944991', '002735013-0401', '01713461923', '1506202222178999', 'BRAC Bank PLC', 'Dhanmondi 27', '060261184', 'Electro Power Plus'])
    vm_buf = io.BytesIO()
    vm_wb.save(vm_buf)
    vm_buf.seek(0)
    vm_file = SimpleUploadedFile('vendors.xlsx', vm_buf.read(), content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    vm_resp = client.post('/api/vendors/upload-vendors/', {'file': vm_file}, format='multipart')
    assert vm_resp.status_code == 201
    assert vm_resp.data['created'] == 1
    assert Vendor.objects.get(vendor_name='Electro Power Plus').vendor_code == '1506202222178999'

    # Direct CSV upload on /api/vendors/upload-csv/
    from django.core.files.uploadedfile import SimpleUploadedFile
    csv_data = (
        ",BRAC IED,,,,,,,,,,,,,,,\n"
        ",Items, Total Bill Amount , Toll/Amount of VDS TDS not Applicable , Net Bill without Toll ,Description,VAT % rate, VAT ,Tax % Rate, TAX , Net Amount , Prev. VDS amount need to deduct ,Other Adjusting, Net Payment ,Budget Code,Remakrs,Payment Date\n"
        ',Direct Upload Vendor,"  10,000 ",0,"  10,000 ",Supply,10,"  1,000 ",5%,  500 ,"  8,500 ",0,0,"  8,500 ",BC-1,,6-Aug-25\n'
    )
    f = SimpleUploadedFile('direct.csv', csv_data.encode('utf-8'), content_type='text/csv')
    up_resp = client.post(
        '/api/vendors/upload-csv/',
        {'file': f, 'reporting_month': 8, 'reporting_year': 2025},
        format='multipart',
    )
    assert up_resp.status_code == 201
    assert up_resp.data['total_transactions'] == 1
    assert up_resp.data['total_vendors'] == 1
    assert Vendor.objects.filter(vendor_name='Direct Upload Vendor').exists()

    # Multi-sheet .xlsx inspect & mapped import
    import io
    import json
    import openpyxl
    wb = openpyxl.Workbook()
    ws1 = wb.active
    ws1.title = 'Aug 2025'
    ws1.append(['', 'BRAC IED'])
    ws1.append(['', 'Items', 'Total Bill Amount', 'Toll/Amount of VDS TDS not Applicable', 'Net Bill without Toll', 'Description', 'VAT % rate', 'VAT', 'Tax % Rate', 'TAX', 'Net Amount', 'Prev. VDS amount need to deduct', 'Other Adjusting', 'Net Payment', 'Budget Code', 'Remakrs', 'Payment Date'])
    ws1.append(['', 'Excel Vendor A', '15,000', '0', '15,000', 'Supply Aug', '10', '1,500', '5%', '750', '12,750', '0', '0', '12,750', 'BC-1', '', '6-Aug-25'])
    ws2 = wb.create_sheet('Summary')
    ws2.append(['Total', '15,000'])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    xlsx_file = SimpleUploadedFile('past_records.xlsx', buf.read(), content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')

    insp = client.post('/api/vendors/inspect-xlsx/', {'file': xlsx_file}, format='multipart')
    assert insp.status_code == 200
    assert len(insp.data['sheets']) == 2
    assert insp.data['sheets'][0]['guessed_month'] == 8
    assert insp.data['sheets'][0]['guessed_year'] == 2025
    assert insp.data['sheets'][1]['selected'] is False

    xlsx_file.seek(0)
    imp = client.post('/api/vendors/import-xlsx/', {
        'file': xlsx_file,
        'mappings': json.dumps([
            {'sheet_name': 'Aug 2025', 'reporting_month': 8, 'reporting_year': 2025, 'selected': True},
            {'sheet_name': 'Summary', 'reporting_month': 1, 'reporting_year': 2025, 'selected': False},
        ]),
    }, format='multipart')
    assert imp.status_code == 201
    assert imp.data['total_transactions'] == 1
    assert Vendor.objects.filter(vendor_name='Excel Vendor A').exists()
