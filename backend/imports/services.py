import csv
import io
import re
from datetime import datetime, date
from decimal import Decimal, InvalidOperation
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from audit.services import log_audit_event
from vendors.models import Vendor, normalize_vendor_name
from aggregation.models import VendorTransaction, VendorAggregation
from .models import CertificateBatch, BatchValidationError, ProcessingLog

# Canonical column names mapped to accepted header aliases (lowercase, stripped)
COLUMN_ALIASES = {
    'vendor_id': ['vendor id', 'vendor code', 'account number', 'account no', 'a/c no'],
    'items': ['items', 'item'],
    'total_bill_amount': ['total bill amount'],
    'toll': [
        'toll/amount of vds tds not applicable',
        'toll/other exempted',
        'amt. of vds tds not applicable',
        'exempted/ additional',
        'additional / exempted',
        'adjustment/ exempted',
        'exempted/ addition',
        'adjust',
    ],
    'net_bill_without_toll': [
        'net bill without toll',
        'net bill without exempted',
        'net bill',
        'net bill amount',
        'bill after adjusting',
    ],
    'description': ['description'],
    'vat_rate': ['vat % rate', 'vat %', 'vat rate'],
    'vat_amount': ['vat'],
    'tax_rate': ['tx % rate', 'tax % rate'],
    'tax_amount': ['tax'],
    'net_amount': ['net amount'],
    'exempted_amount': ['exempted will be added', 'prev. vds amount need to deduct'],
    'other_adjusting': [
        'other adjusting',
        'other adjusting (paid prior as advance)',
        'return back',
    ],
    'net_payment_by_bank': ['net payment by bank', 'net payment'],
    'budget_code': ['budget code'],
    'remarks': ['remarks', 'remakrs'],
    'payment_date': ['payment date', 'date of payment'],
}

REQUIRED_CANONICAL_KEYS = [
    'items',
    'total_bill_amount',
    'description',
    'vat_amount',
    'tax_amount',
    'net_amount',
    'net_payment_by_bank',
    'payment_date',
]

MONETARY_KEYS = [
    'total_bill_amount',
    'toll',
    'net_bill_without_toll',
    'vat_amount',
    'tax_amount',
    'net_amount',
    'exempted_amount',
    'other_adjusting',
    'net_payment_by_bank',
]

PERCENTAGE_KEYS = ['vat_rate', 'tax_rate']

DATE_FORMATS_US_FIRST = [
    '%Y-%m-%d',
    '%d-%b-%y',
    '%d-%b-%Y',
    '%d-%B-%y',
    '%d-%B-%Y',
    '%m/%d/%Y',
    '%d/%m/%Y',
    '%d-%m-%Y',
    '%d-%m-%y',
    '%d/%m/%y',
    '%Y/%m/%d',
    '%d.%m.%Y',
    '%d %b %Y',
    '%d %B %Y',
    '%Y-%m-%d %H:%M:%S',
]

DATE_FORMATS_DMY_FIRST = [
    '%Y-%m-%d',
    '%d-%b-%y',
    '%d-%b-%Y',
    '%d-%B-%y',
    '%d-%B-%Y',
    '%d/%m/%Y',
    '%m/%d/%Y',
    '%d-%m-%Y',
    '%d-%m-%y',
    '%d/%m/%y',
    '%Y/%m/%d',
    '%d.%m.%Y',
    '%d %b %Y',
    '%d %B %Y',
    '%Y-%m-%d %H:%M:%S',
]


def sanitize_csv_cell(value) -> str:
    """Prevent CSV/formula injection when exporting CSV reports."""
    text = '' if value is None else str(value)
    if text and text[0] in ('=', '+', '-', '@', '\t', '\r'):
        return f"'{text}"
    return text


def parse_decimal(raw_value: str | None, allow_blank: bool = True) -> Decimal:
    text = (raw_value or '').strip()
    if not text or text == '-':
        if allow_blank:
            return Decimal('0.00')
        raise ValueError('Value is required.')
    cleaned = text.replace(',', '').replace(' ', '')
    if cleaned == '-':
        return Decimal('0.00')
    try:
        return Decimal(cleaned).quantize(Decimal('0.01'))
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"Invalid monetary value '{raw_value}'.") from exc


def parse_percentage(raw_value: str | None) -> Decimal | None:
    text = (raw_value or '').strip()
    if not text or text == '-':
        return None
    cleaned = text.replace('%', '').replace(',', '').strip()
    if not cleaned or cleaned == '-':
        return None
    try:
        return Decimal(cleaned).quantize(Decimal('0.01'))
    except (InvalidOperation, ValueError) as exc:
        raise ValueError(f"Invalid percentage value '{raw_value}'.") from exc


def parse_payment_date(raw_value: str | None, prefer_us_slash: bool = True) -> date | None:
    text = (raw_value or '').strip()
    if not text or text == '-':
        return None
    formats = DATE_FORMATS_US_FIRST if prefer_us_slash else DATE_FORMATS_DMY_FIRST
    for fmt in formats:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Invalid date format '{raw_value}'.")


def _map_header_row(row_cells: list[str]) -> dict[str, int]:
    """Map canonical column keys to column indices if this row is the CSV header."""
    col_map: dict[str, int] = {}
    normalized_cells = [normalize_vendor_name(c).lower() for c in row_cells]
    for idx, cell in enumerate(normalized_cells):
        if not cell:
            continue
        for key, aliases in COLUMN_ALIASES.items():
            if cell in aliases and key not in col_map:
                col_map[key] = idx
    return col_map


def _read_csv_rows(batch: CertificateBatch):
    if not batch.original_file:
        raise ValueError('No CSV file has been uploaded for this batch.')
    batch.original_file.open('rb')
    try:
        raw_bytes = batch.original_file.read()
    finally:
        batch.original_file.close()

    try:
        text = raw_bytes.decode('utf-8-sig')
    except UnicodeDecodeError:
        text = raw_bytes.decode('latin-1')

    all_rows = list(csv.reader(io.StringIO(text)))
    if not all_rows:
        raise ValueError('The uploaded CSV file is empty.')

    # Locate the header row within the first 15 rows (handles title/banner rows like BRAC IED)
    header_idx = None
    col_map: dict[str, int] = {}
    for idx, row_cells in enumerate(all_rows[:15]):
        candidate_map = _map_header_row(row_cells)
        if all(k in candidate_map for k in REQUIRED_CANONICAL_KEYS):
            header_idx = idx
            col_map = candidate_map
            break

    if header_idx is None:
        raise ValueError(
            'Could not find required CSV columns (Items, Total Bill Amount, Description, VAT, TAX, Net Amount, Net Payment, Payment Date).'
        )

    # Detect whether slash dates in the file use MM/DD/YYYY (e.g. 8/13/2025)
    prefer_us_slash = False
    pdate_col = col_map['payment_date']
    for row_cells in all_rows[header_idx + 1:]:
        if pdate_col < len(row_cells):
            val = (row_cells[pdate_col] or '').strip()
            if '/' in val:
                parts = val.split('/')
                if len(parts) == 3:
                    try:
                        if int(parts[1]) > 12:
                            prefer_us_slash = True
                            break
                    except ValueError:
                        pass

    # Detect BRAC IED format: banner rows above header, Vendor ID column, OR BRAC-specific column headers
    header_lower = [normalize_vendor_name(c).lower() for c in all_rows[header_idx]]
    is_brac_format = (
        header_idx > 0
        or 'vendor_id' in col_map
        or 'prev. vds amount need to deduct' in header_lower
        or 'net payment' in header_lower
        or 'remakrs' in header_lower
    )

    data_rows = []
    last_vendor_name = ''
    last_vendor_id = ''
    for line_no, row_cells in enumerate(all_rows[header_idx + 1:], start=header_idx + 2):
        # Stop at reconciliation footer section
        joined_start = ' '.join((c or '').strip().lower() for c in row_cells[:6])
        if any(tok in joined_start for tok in ('tds reconcile', 'vds reconcile', 'reconcilliation', 'reconciliation')):
            break

        # Skip completely empty lines
        if all((c or '').strip() == '' for c in row_cells):
            continue

        def get_cell(key: str) -> str:
            idx = col_map.get(key)
            if idx is None or idx >= len(row_cells):
                return ''
            return row_cells[idx] or ''

        vendor_id_val = normalize_vendor_name(get_cell('vendor_id'))
        items_val = normalize_vendor_name(get_cell('items'))
        desc_val = normalize_vendor_name(get_cell('description'))
        pdate_val = (get_cell('payment_date') or '').strip()

        # Skip repeated header rows (e.g., mid-sheet header repeats)
        if items_val.lower() in ('items', 'item') and desc_val.lower() == 'description':
            continue

        # Skip grand-total / adjustment summary rows (no vendor/item, no description, no payment date)
        if not vendor_id_val and not items_val and not desc_val and not pdate_val:
            continue

        # Skip footer/note rows without a payment date and without any primary monetary amount
        if not pdate_val:
            raw_bill = (get_cell('total_bill_amount') or '').strip()
            has_money = any(
                (get_cell(k) or '').strip() not in ('', '-', '0', '0.0', '0.00')
                for k in ('total_bill_amount', 'net_amount', 'net_payment_by_bank', 'vat_amount', 'tax_amount')
            )
            if not has_money:
                continue
            if re.search(r'[A-Za-z]', raw_bill):
                continue
            if items_val.lower().startswith(('total', 'adjustment of payment', 'tds vds report', 'office rent')) or desc_val.lower().startswith(('total', 'adjustment of payment')):
                continue

        if is_brac_format:
            if items_val:
                last_vendor_name = items_val
            if vendor_id_val:
                last_vendor_id = vendor_id_val
            elif items_val and not vendor_id_val:
                last_vendor_id = ''
            vendor_name = items_val or last_vendor_name
            vendor_id = vendor_id_val or last_vendor_id
            details_text = desc_val or items_val
        else:
            vendor_name = desc_val
            vendor_id = vendor_id_val
            details_text = items_val

        data_rows.append({
            'row_number': line_no,
            'vendor_id': vendor_id,
            'vendor_name': vendor_name,
            'details_text': details_text,
            'total_bill_amount': get_cell('total_bill_amount'),
            'toll': get_cell('toll'),
            'net_bill_without_toll': get_cell('net_bill_without_toll'),
            'vat_rate': get_cell('vat_rate'),
            'vat_amount': get_cell('vat_amount'),
            'tax_rate': get_cell('tax_rate'),
            'tax_amount': get_cell('tax_amount'),
            'net_amount': get_cell('net_amount'),
            'exempted_amount': get_cell('exempted_amount'),
            'other_adjusting': get_cell('other_adjusting'),
            'net_payment_by_bank': get_cell('net_payment_by_bank'),
            'budget_code': normalize_vendor_name(get_cell('budget_code')),
            'remarks': normalize_vendor_name(get_cell('remarks')),
            'payment_date': pdate_val,
            'raw': {k: get_cell(k) for k in col_map},
        })

    if not data_rows:
        raise ValueError('The uploaded CSV file contains headers but no transaction rows.')

    return data_rows, prefer_us_slash


def validate_batch_csv(batch: CertificateBatch, user=None, request=None) -> dict:
    batch.status = CertificateBatch.STATUS_VALIDATING
    batch.save(update_fields=['status'])

    BatchValidationError.objects.filter(batch=batch).delete()

    try:
        rows, prefer_us_slash = _read_csv_rows(batch)
    except ValueError as exc:
        BatchValidationError.objects.create(
            batch=batch,
            row_number=1,
            column_name='HEADER',
            error_code='INVALID_STRUCTURE',
            error_message=str(exc),
            raw_value='',
            raw_row={},
        )
        batch.status = CertificateBatch.STATUS_VALIDATION_FAILED
        batch.invalid_row_count = 1
        batch.total_transactions = 0
        batch.total_vendors = 0
        batch.validation_summary = {'structure_error': str(exc), 'error_count': 1}
        batch.save()
        ProcessingLog.objects.create(
            batch=batch,
            step='validate',
            status='failed',
            message=str(exc),
            created_by=user,
        )
        return batch.validation_summary

    errors_to_create = []
    invalid_rows = set()
    unique_vendors = set()

    for row in rows:
        idx = row['row_number']
        vendor_name = row['vendor_name']
        vendor_id = row.get('vendor_id', '')
        if not vendor_name and not vendor_id:
            invalid_rows.add(idx)
            errors_to_create.append(
                BatchValidationError(
                    batch=batch,
                    row_number=idx,
                    column_name='Vendor',
                    error_code='MISSING_VENDOR',
                    error_message='Vendor name or Vendor ID is required.',
                    raw_value='',
                    raw_row=row['raw'],
                )
            )
        else:
            unique_vendors.add(vendor_id or vendor_name)

        for key in MONETARY_KEYS:
            try:
                parse_decimal(row[key], allow_blank=True)
            except ValueError as exc:
                invalid_rows.add(idx)
                errors_to_create.append(
                    BatchValidationError(
                        batch=batch,
                        row_number=idx,
                        column_name=key,
                        error_code='INVALID_AMOUNT',
                        error_message=str(exc),
                        raw_value=row[key] or '',
                        raw_row=row['raw'],
                    )
                )

        for key in PERCENTAGE_KEYS:
            try:
                parse_percentage(row[key])
            except ValueError as exc:
                invalid_rows.add(idx)
                errors_to_create.append(
                    BatchValidationError(
                        batch=batch,
                        row_number=idx,
                        column_name=key,
                        error_code='INVALID_PERCENTAGE',
                        error_message=str(exc),
                        raw_value=row[key] or '',
                        raw_row=row['raw'],
                    )
                )

        try:
            parse_payment_date(row['payment_date'], prefer_us_slash=prefer_us_slash)
        except ValueError as exc:
            invalid_rows.add(idx)
            errors_to_create.append(
                BatchValidationError(
                    batch=batch,
                    row_number=idx,
                    column_name='Payment Date',
                    error_code='INVALID_DATE',
                    error_message=str(exc),
                    raw_value=row['payment_date'] or '',
                    raw_row=row['raw'],
                )
            )

    if errors_to_create:
        BatchValidationError.objects.bulk_create(errors_to_create)

    total_rows = len(rows)
    batch.total_transactions = total_rows
    batch.total_vendors = len(unique_vendors)
    batch.invalid_row_count = len(invalid_rows)
    batch.validation_summary = {
        'total_rows': total_rows,
        'unique_vendors': len(unique_vendors),
        'invalid_row_count': len(invalid_rows),
        'error_count': len(errors_to_create),
        'is_valid': len(errors_to_create) == 0,
    }
    batch.status = (
        CertificateBatch.STATUS_VALIDATION_FAILED
        if errors_to_create
        else CertificateBatch.STATUS_UPLOADED
    )
    batch.save()

    ProcessingLog.objects.create(
        batch=batch,
        step='validate',
        status='failed' if errors_to_create else 'success',
        message=f"Validated {total_rows} rows across {len(unique_vendors)} vendors. Errors: {len(errors_to_create)}.",
        details=batch.validation_summary,
        created_by=user,
    )
    log_audit_event(
        user=user,
        action='validate_batch',
        module='imports',
        object_type='CertificateBatch',
        object_id=batch.id,
        description=f"Validated batch {batch.batch_reference}: {len(errors_to_create)} error(s) found.",
        request=request,
        metadata=batch.validation_summary,
    )
    return batch.validation_summary


def process_batch_csv(batch: CertificateBatch, user=None, request=None) -> dict:
    summary = validate_batch_csv(batch, user=user, request=request)
    if not summary.get('is_valid'):
        raise ValueError('Batch failed validation. Resolve all validation errors before processing.')

    rows, prefer_us_slash = _read_csv_rows(batch)

    batch.status = CertificateBatch.STATUS_PROCESSING
    batch.save(update_fields=['status'])

    with transaction.atomic():
        VendorAggregation.objects.filter(batch=batch).delete()
        VendorTransaction.objects.filter(batch=batch).delete()

        vendor_cache: dict[tuple[str, str], Vendor] = {}
        transactions_to_create = []
        agg_buckets: dict[int, dict] = {}

        for row in rows:
            vendor_name = row['vendor_name']
            vendor_id = row.get('vendor_id', '')
            cache_key = (vendor_id.lower(), vendor_name.lower())
            if cache_key not in vendor_cache:
                vendor = None
                if vendor_id:
                    vendor = Vendor.objects.filter(
                        Q(vendor_code__iexact=vendor_id) | Q(account_number__iexact=vendor_id)
                    ).first()
                if vendor is None and vendor_name:
                    vendor, _ = Vendor.get_or_create_by_name(vendor_name)
                    if vendor_id and (not vendor.account_number):
                        vendor.account_number = vendor_id
                        vendor.vendor_code = vendor_id
                        vendor.save(update_fields=['account_number', 'vendor_code'])
                if vendor is None and vendor_id:
                    vendor, _ = Vendor.get_or_create_by_name(vendor_id)
                vendor_cache[cache_key] = vendor
            vendor = vendor_cache[cache_key]

            total_bill = parse_decimal(row['total_bill_amount'])
            toll_amt = parse_decimal(row['toll'])
            net_bill = parse_decimal(row['net_bill_without_toll'])
            vat_pct = parse_percentage(row['vat_rate'])
            vat_amt = parse_decimal(row['vat_amount'])
            tax_pct = parse_percentage(row['tax_rate'])
            tax_amt = parse_decimal(row['tax_amount'])
            net_amt = parse_decimal(row['net_amount'])
            exempted_amt = parse_decimal(row['exempted_amount'])
            other_adj = parse_decimal(row['other_adjusting'])
            net_payment = parse_decimal(row['net_payment_by_bank'])
            payment_date = parse_payment_date(row['payment_date'], prefer_us_slash=prefer_us_slash)

            transactions_to_create.append(
                VendorTransaction(
                    batch=batch,
                    vendor=vendor,
                    items=row['details_text'][:255],
                    total_bill_amount=total_bill,
                    toll_vds_tds_not_applicable=toll_amt,
                    net_bill_without_toll=net_bill,
                    vat_percentage=vat_pct,
                    vat_amount=vat_amt,
                    tax_percentage=tax_pct,
                    tax_amount=tax_amt,
                    net_amount=net_amt,
                    exempted_amount=exempted_amt,
                    other_adjusting=other_adj,
                    net_payment_by_bank=net_payment,
                    budget_code=row['budget_code'][:100],
                    remarks=row['remarks'],
                    payment_date=payment_date,
                    source_row_number=row['row_number'],
                )
            )

            if vendor.id not in agg_buckets:
                agg_buckets[vendor.id] = {
                    'vendor': vendor,
                    'transaction_count': 0,
                    'total_bill_amount': Decimal('0.00'),
                    'total_toll_vds_tds_not_applicable': Decimal('0.00'),
                    'total_net_bill_without_toll': Decimal('0.00'),
                    'total_vat': Decimal('0.00'),
                    'total_tax': Decimal('0.00'),
                    'total_net_amount': Decimal('0.00'),
                    'total_exempted': Decimal('0.00'),
                    'total_other_adjusting': Decimal('0.00'),
                    'total_net_payment_by_bank': Decimal('0.00'),
                }

            bucket = agg_buckets[vendor.id]
            bucket['transaction_count'] += 1
            bucket['total_bill_amount'] += total_bill
            bucket['total_toll_vds_tds_not_applicable'] += toll_amt
            bucket['total_net_bill_without_toll'] += net_bill
            bucket['total_vat'] += vat_amt
            bucket['total_tax'] += tax_amt
            bucket['total_net_amount'] += net_amt
            bucket['total_exempted'] += exempted_amt
            bucket['total_other_adjusting'] += other_adj
            bucket['total_net_payment_by_bank'] += net_payment

        VendorTransaction.objects.bulk_create(transactions_to_create)
        VendorAggregation.objects.bulk_create([
            VendorAggregation(batch=batch, **bucket)
            for bucket in agg_buckets.values()
        ])

        batch.total_transactions = len(transactions_to_create)
        batch.total_vendors = len(agg_buckets)
        batch.status = CertificateBatch.STATUS_READY_FOR_REVIEW
        batch.processed_at = timezone.now()
        batch.save()

    ProcessingLog.objects.create(
        batch=batch,
        step='process',
        status='success',
        message=f"Processed {batch.total_transactions} transactions into {batch.total_vendors} vendor aggregations.",
        created_by=user,
    )
    log_audit_event(
        user=user,
        action='process_batch',
        module='imports',
        object_type='CertificateBatch',
        object_id=batch.id,
        description=f"Processed batch {batch.batch_reference}: {batch.total_transactions} transactions, {batch.total_vendors} vendors.",
        request=request,
        metadata={
            'total_transactions': batch.total_transactions,
            'total_vendors': batch.total_vendors,
        },
    )
    return {
        'total_transactions': batch.total_transactions,
        'total_vendors': batch.total_vendors,
        'status': batch.status,
    }
