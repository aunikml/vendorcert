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
