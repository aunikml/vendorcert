from decimal import Decimal
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.management import call_command

from accounts.models import User, Role
from aggregation.models import VendorAggregation, VendorTransaction
from imports.models import CertificateBatch, BatchValidationError
from imports.services import validate_batch_csv, process_batch_csv, sanitize_csv_cell
from vendors.models import Vendor


VALID_CSV = (
    "Items,Total Bill Amount,Toll/Amount of VDS TDS not Applicable,Net Bill without Toll,"
    "Description,VAT % rate,VAT,Tx % Rate,TAX,Net Amount,Exempted will be added,"
    "Other Adjusting,Net Payment by Bank,Budget Code,Remarks,Payment Date\n"
    "Office Supplies,\"1,000.50\",0.00,\"1,000.50\",Acme Corp,15.00,150.08,5.00,50.03,"
    "800.39,0.00,0.00,800.39,BC-101,First payment,2026-12-05\n"
    "Printer Paper,\"2,000.00\",100.00,\"1,900.00\",Acme Corp,15.00,285.00,5.00,95.00,"
    "1520.00,0.00,0.00,\"1,520.00\",BC-101,Second payment,05/12/2026\n"
    "Courier Service,500.00,,500.00,Acme Corporation,0.00,0.00,2.00,10.00,"
    "490.00,0.00,0.00,490.00,BC-202,Separate vendor name,10-12-2026\n"
)

INVALID_CSV = (
    "Items,Total Bill Amount,Toll/Amount of VDS TDS not Applicable,Net Bill without Toll,"
    "Description,VAT % rate,VAT,Tx % Rate,TAX,Net Amount,Exempted will be added,"
    "Other Adjusting,Net Payment by Bank,Budget Code,Remarks,Payment Date\n"
    "Item 1,NOT_A_NUMBER,0,0,,15,0,5,0,0,0,0,0,BC-1,Missing vendor & bad amount,not-a-date\n"
)


@pytest.mark.django_db
def test_csv_processing_decimal_aggregation_and_no_vendor_merge():
    call_command('seed_rbac')
    role = Role.objects.get(name='Data Entry Operator')
    user = User.objects.create_user(
        username='csv_op', email='csv@example.com', full_name='CSV Op', password='StrongPassword123!', role=role
    )
    batch = CertificateBatch.objects.create(
        reporting_month=12,
        reporting_year=2026,
        financial_year='2026-2027',
        uploaded_by=user,
    )
    batch.original_file = SimpleUploadedFile('december.csv', VALID_CSV.encode('utf-8'), content_type='text/csv')
    batch.original_filename = 'december.csv'
    batch.save()

    result = process_batch_csv(batch, user=user)
    assert result['total_transactions'] == 3
    assert result['total_vendors'] == 2  # "Acme Corp" and "Acme Corporation" must NOT merge

    acme_corp = Vendor.objects.get(vendor_name='Acme Corp')
    agg = VendorAggregation.objects.get(batch=batch, vendor=acme_corp)
    assert agg.transaction_count == 2
    assert agg.total_bill_amount == Decimal('3000.50')
    assert agg.total_vat == Decimal('435.08')
    assert agg.total_tax == Decimal('145.03')
    assert agg.total_net_payment_by_bank == Decimal('2320.39')
    assert VendorTransaction.objects.filter(batch=batch, vendor=acme_corp).count() == 2


@pytest.mark.django_db
def test_csv_validation_flags_errors():
    batch = CertificateBatch.objects.create(
        reporting_month=12,
        reporting_year=2026,
        financial_year='2026-2027',
    )
    batch.original_file = SimpleUploadedFile('bad.csv', INVALID_CSV.encode('utf-8'), content_type='text/csv')
    batch.original_filename = 'bad.csv'
    batch.save()

    summary = validate_batch_csv(batch)
    assert summary['is_valid'] is False
    assert batch.status == CertificateBatch.STATUS_VALIDATION_FAILED
    assert BatchValidationError.objects.filter(batch=batch, error_code='MISSING_VENDOR').exists()
    assert BatchValidationError.objects.filter(batch=batch, error_code='INVALID_AMOUNT').exists()
    assert BatchValidationError.objects.filter(batch=batch, error_code='INVALID_DATE').exists()


def test_csv_injection_sanitization():
    assert sanitize_csv_cell('=CMD()') == "'=CMD()"
    assert sanitize_csv_cell('+1+1') == "'+1+1"
    assert sanitize_csv_cell('-100') == "'-100"
    assert sanitize_csv_cell('@SUM(A1)') == "'@SUM(A1)"
    assert sanitize_csv_cell('Normal Text') == 'Normal Text'


BRAC_IED_CSV = (
    ",BRAC IED,,,,,,,,,,,,,,,\n"
    ",VAT TAX Calc for EFT Payment of Vendor Bill,,,,,,,,,,,,,,,\n"
    ",Paid on Aug 2025,,,,,,,,,,,,,,,\n"
    ",Items, Total Bill Amount , Toll/Amount of VDS TDS not Applicable , Net Bill without Toll ,Description,VAT % rate, VAT ,Tax % Rate, TAX , Net Amount , Prev. VDS amount need to deduct ,Other Adjusting, Net Payment ,Budget Code,Remakrs,Payment Date\n"
    ',SAS Car Solution,"  100,965 ",  370 ,"  100,595 ","SAS Car Solution,Car rental Service, Inv: SAS/ 25-504 to 512",15,"  13,121 ",5%,"  4,374 ","  83,100 ",  370 ,  -   ,"  83,470 ",137-581111-01,,6-Aug-25\n'
    ',Brac Center Inn,"  40,480 ",,,Customer ID Q4286,15,"  5,280 ",5%,"  1,760 ","  33,440 ",,,"  33,440 ",116-581919-10,,8/13/2025\n'
    ',,"  23,100 ",,,,5,"  1,100 ",2%,  440 ,"  21,560 ",,,"  21,560 ",116-581919-10,,8/13/2025\n'
    ',,"  164,545 ",,"  100,595 ",,,"  19,501 ",,"  6,574 ","  138,100 ",  370 ,  -   ,"  138,470 ",,,\n'
    ",TDS Reconcile,,,,,VDS Reconcile,,,,,,,,,,\n"
    ',Based on Out Total Summary Sheet,,,"  296,247 ",,,,,,,,,,,,,\n'
)


@pytest.mark.django_db
def test_brac_ied_csv_format_parsing_and_aggregation():
    call_command('seed_rbac')
    role = Role.objects.get(name='Data Entry Operator')
    user = User.objects.create_user(
        username='brac_op', email='brac_op@example.com', full_name='BRAC Op', password='StrongPassword123!', role=role
    )
    batch = CertificateBatch.objects.create(
        reporting_month=8,
        reporting_year=2025,
        financial_year='2025-2026',
        uploaded_by=user,
    )
    batch.original_file = SimpleUploadedFile('aug_2025.csv', BRAC_IED_CSV.encode('utf-8'), content_type='text/csv')
    batch.original_filename = 'aug_2025.csv'
    batch.save()

    result = process_batch_csv(batch, user=user)
    assert result['total_transactions'] == 3
    assert result['total_vendors'] == 2

    sas = Vendor.objects.get(vendor_name='SAS Car Solution')
    sas_agg = VendorAggregation.objects.get(batch=batch, vendor=sas)
    assert sas_agg.total_bill_amount == Decimal('100965.00')
    assert sas_agg.total_tax == Decimal('4374.00')

    bci = Vendor.objects.get(vendor_name='Brac Center Inn')
    bci_agg = VendorAggregation.objects.get(batch=batch, vendor=bci)
    assert bci_agg.transaction_count == 2
    assert bci_agg.total_bill_amount == Decimal('63580.00')
    assert bci_agg.total_tax == Decimal('2200.00')


@pytest.mark.django_db
def test_bulk_csv_vendor_id_and_reconcilliation_footer():
    existing_vendor = Vendor.objects.create(
        vendor_name='Camera Bazar Ltd',
        account_number='ACC-998877',
    )
    csv_data = (
        "BRAC IED,,,,,,,,,,,,,,,\n"
        "VAT TAX Calc of Vendor Bill,,,,,,,,,,,,,,,\n"
        "Paid on July 2025,,,,,,,,,,,,,,,\n"
        "Vendor ID,Items,Total Bill Amount,Toll/Amount of VDS TDS not Applicable,Net Bill without Toll,Description,VAT % rate,VAT,Tx % Rate,TAX,Net Amount,Exempted will be added,Other Adjusting,Net Payment by Bank,Budget Code,Remarks,Payment Date\n"
        'ACC-998877,Camera Bazar,"  360,106 ",  -   ,"  360,106 ","Camera Bazar,HDD& SSD Purchase , Inv: 2024-2025-002",10,"  32,737 ",5%,"  16,368 ","  311,001 ",  -   ,  -   ,"  311,001 ",111-580909-16,,2-Jul-2025\n'
        ',,"  360,106 ",,"  360,106 ",,,"  32,737 ",,"  16,368 ","  311,001 ",,,"  311,001 ",,,\n'
        ',,,,,,"  (25,394)",,,,,,,,,,\n'
        "Reconcilliation of TDS July 2025,,,,,Reconcilliation of VDS July 2025,,,,,,,,,,\n"
        "Based on Out Total Summary Sheet,,,360106,,,,,,,,,,,,,\n"
    )
    batch = CertificateBatch.objects.create(
        reporting_month=7,
        reporting_year=2025,
        financial_year='2025-2026',
    )
    batch.original_file = SimpleUploadedFile('july_2025.csv', csv_data.encode('utf-8'), content_type='text/csv')
    batch.original_filename = 'july_2025.csv'
    batch.save()

    result = process_batch_csv(batch)
    assert result['total_transactions'] == 1
    assert result['total_vendors'] == 1
    tx = VendorTransaction.objects.get(batch=batch)
    assert tx.vendor_id == existing_vendor.id
    assert tx.total_bill_amount == Decimal('360106.00')
    assert tx.tax_amount == Decimal('16368.00')


