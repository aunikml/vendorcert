import csv
import io
import re
from datetime import date, datetime
import openpyxl


MONTH_LOOKUP = {
    'jan': 1, 'january': 1,
    'feb': 2, 'february': 2,
    'mar': 3, 'march': 3,
    'apr': 4, 'april': 4,
    'may': 5,
    'jun': 6, 'june': 6,
    'jul': 7, 'july': 7,
    'aug': 8, 'august': 8,
    'sep': 9, 'sept': 9, 'september': 9,
    'oct': 10, 'october': 10,
    'nov': 11, 'november': 11,
    'dec': 12, 'december': 12,
}


def guess_month_year_from_sheet_name(sheet_name: str, fallback_year: int) -> tuple[int | None, int]:
    lowered = (sheet_name or '').lower()
    tokens = re.findall(r'[a-z]+|\d+', lowered)

    guessed_month = None
    guessed_year = fallback_year

    for tok in tokens:
        if tok in MONTH_LOOKUP and guessed_month is None:
            guessed_month = MONTH_LOOKUP[tok]
        elif tok.isdigit():
            val = int(tok)
            if 2000 <= val <= 2100:
                guessed_year = val
            elif 10 <= val <= 99:
                guessed_year = 2000 + val
            elif 1 <= val <= 12 and guessed_month is None:
                guessed_month = val

    return guessed_month, guessed_year


def inspect_xlsx_workbook(file_obj, fallback_year: int) -> list[dict]:
    file_obj.seek(0)
    wb = openpyxl.load_workbook(file_obj, data_only=True, read_only=True)
    sheets = []
    try:
        for name in wb.sheetnames:
            ws = wb[name]
            row_count = ws.max_row or 0
            guessed_month, guessed_year = guess_month_year_from_sheet_name(name, fallback_year)
            sheets.append({
                'sheet_name': name,
                'row_count': row_count,
                'guessed_month': guessed_month,
                'guessed_year': guessed_year,
                'selected': guessed_month is not None and row_count > 1,
            })
    finally:
        wb.close()
    return sheets


def sheet_to_csv_bytes(ws) -> bytes:
    out = io.StringIO()
    writer = csv.writer(out)
    for row in ws.iter_rows(values_only=True):
        formatted = []
        for cell in row:
            if cell is None:
                formatted.append('')
            elif isinstance(cell, datetime):
                formatted.append(cell.date().strftime('%Y-%m-%d'))
            elif isinstance(cell, date):
                formatted.append(cell.strftime('%Y-%m-%d'))
            else:
                formatted.append(str(cell))
        writer.writerow(formatted)
    return out.getvalue().encode('utf-8')


def _clean_vendor_cell(val) -> str:
    if val is None:
        return ''
    text = re.sub(r'\s+', ' ', str(val).strip()).strip("'").strip('।').strip()
    if text.upper() in ('N/A', 'NA', 'NONE', '-'):
        return ''
    return text


def parse_vendor_master_rows(file_obj, filename: str) -> list[dict]:
    """Parse an .xlsx or .csv vendor master sheet with Vendor Name, Address, TIN, BIN, Mobile, Bank details."""
    lower = filename.lower()
    raw_rows: list[list[str]] = []
    file_obj.seek(0)

    if lower.endswith('.xlsx'):
        wb = openpyxl.load_workbook(file_obj, data_only=True, read_only=True)
        try:
            ws = wb.active
            for row in ws.iter_rows(values_only=True):
                raw_rows.append(['' if c is None else str(c) for c in row])
        finally:
            wb.close()
    elif lower.endswith('.csv'):
        raw_bytes = file_obj.read()
        try:
            text = raw_bytes.decode('utf-8-sig')
        except UnicodeDecodeError:
            text = raw_bytes.decode('latin-1')
        raw_rows = list(csv.reader(io.StringIO(text)))
    else:
        raise ValueError('Only .xlsx or .csv files are supported.')

    if not raw_rows:
        raise ValueError('Uploaded file is empty.')

    aliases = {
        'vendor_name': ['vendor name', 'name'],
        'address': ['address'],
        'tax_id': ['tin', 'tax id'],
        'bin_id': ['bin', 'bin id'],
        'phone': ['mobile', 'phone', 'contact'],
        'account_number': ['account number', 'account no', 'a/c no'],
        'bank_name': ['bank name', 'bank'],
        'branch_name': ['branch name', 'branch'],
        'routing_number': ['routing number', 'routing no'],
        'account_name': ['account name'],
    }

    header_idx = None
    col_map: dict[str, int] = {}
    for idx, row in enumerate(raw_rows[:10]):
        candidate: dict[str, int] = {}
        for c_idx, cell in enumerate(row):
            norm = re.sub(r'\s+', ' ', (cell or '').strip().lower())
            for key, names in aliases.items():
                if norm in names and key not in candidate:
                    candidate[key] = c_idx
        if 'vendor_name' in candidate:
            header_idx = idx
            col_map = candidate
            break

    if header_idx is None:
        raise ValueError('Could not find "Vendor Name" column in the uploaded file.')

    parsed = []
    for row in raw_rows[header_idx + 1:]:
        name_idx = col_map['vendor_name']
        v_name = _clean_vendor_cell(row[name_idx] if name_idx < len(row) else '')
        if not v_name:
            continue
        item = {'vendor_name': v_name}
        for key, c_idx in col_map.items():
            if key == 'vendor_name':
                continue
            item[key] = _clean_vendor_cell(row[c_idx] if c_idx < len(row) else '')
        parsed.append(item)

    return parsed
