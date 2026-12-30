import base64
import html
import os
import shutil
import subprocess
import tempfile
from decimal import Decimal
from pathlib import Path
from django.db.models import Q, Sum

from aggregation.models import VendorTransaction
from S3_TDS.services import get_period_date_range
from .models import VdsCertificate, VdsTemplate


def _fmt_tk(val: Decimal) -> str:
    if val == val.to_integral_value():
        return f"{int(val):,}"
    return f"{val:,.2f}"


DEFAULT_VDS_FIELD_MAPPING = {
    'supplier_name': 'vendor_name',
    'supplier_bin': 'bin_id',
    'supply_value': 'total_bill_amount',
    'vat_amount': 'vat_amount',
    'vds_deducted': 'vat_amount',
}

VDS_FIELD_OPTIONS = {
    'supplier_name': [
        ('vendor_name', 'Vendor Name (vendor.vendor_name)'),
        ('normalized_name', 'Normalized Name (vendor.normalized_name)'),
    ],
    'supplier_bin': [
        ('bin_id', 'BIN ID (vendor.bin_id)'),
        ('tax_id', 'Tax ID / TIN (vendor.tax_id)'),
        ('vendor_code', 'Vendor Code (vendor.vendor_code)'),
    ],
    'supply_value': [
        ('total_bill_amount', 'Total Bill Amount (tx.total_bill_amount)'),
        ('net_bill_without_toll', 'Net Bill without Toll (tx.net_bill_without_toll)'),
        ('net_amount', 'Net Amount (tx.net_amount)'),
        ('net_payment_by_bank', 'Net Payment by Bank (tx.net_payment_by_bank)'),
    ],
    'vat_amount': [
        ('vat_amount', 'VAT Amount (tx.vat_amount)'),
    ],
    'vds_deducted': [
        ('vat_amount', 'VAT Amount (tx.vat_amount)'),
        ('exempted_amount', 'Prev. VDS / Exempted Amount (tx.exempted_amount)'),
        ('tax_amount', 'TAX Amount (tx.tax_amount)'),
    ],
}


def resolve_vds_mapping(template: VdsTemplate | None) -> dict[str, str]:
    raw = (template.field_mapping if template and isinstance(template.field_mapping, dict) else {}) or {}
    resolved = dict(DEFAULT_VDS_FIELD_MAPPING)
    for key, options in VDS_FIELD_OPTIONS.items():
        allowed = {opt[0] for opt in options}
        if raw.get(key) in allowed:
            resolved[key] = raw[key]
    return resolved


def get_vendor_vds_summary(
    vendor,
    period_type: str,
    reporting_year: int,
    period_value: int,
    template: VdsTemplate | None = None,
) -> dict:
    tpl = template or VdsTemplate.get_active()
    fmap = resolve_vds_mapping(tpl)
    period_from, period_to = get_period_date_range(period_type, reporting_year, period_value)
    months = list(range(period_from.month, period_to.month + 1))

    qs = VendorTransaction.objects.select_related('vds_challan', 'tds_challan').filter(vendor=vendor).filter(
        Q(payment_date__gte=period_from, payment_date__lte=period_to)
        | Q(payment_date__isnull=True, batch__reporting_year=reporting_year, batch__reporting_month__in=months)
    ).order_by('payment_date', 'source_row_number')

    agg = qs.aggregate(
        total_supply_amount=Sum(fmap['supply_value']),
        total_vat_amount=Sum(fmap['vat_amount']),
        total_vds_deducted=Sum(fmap['vds_deducted']),
    )
    total_supply = agg['total_supply_amount'] or Decimal('0.00')
    total_vat = agg['total_vat_amount'] or Decimal('0.00')
    total_vds = agg['total_vds_deducted'] or Decimal('0.00')

    return {
        'period_from': period_from,
        'period_to': period_to,
        'transactions': qs,
        'transaction_count': qs.count(),
        'total_supply_amount': total_supply,
        'total_vat_amount': total_vat,
        'total_vds_deducted': total_vds,
    }


def _file_to_data_uri(image_field) -> str:
    if not image_field or not getattr(image_field, 'path', None):
        return ''
    path = image_field.path
    if not os.path.exists(path):
        return ''
    ext = Path(path).suffix.lower().lstrip('.')
    mime = 'image/png' if ext == 'png' else ('image/jpeg' if ext in ('jpg', 'jpeg') else f'image/{ext}')
    with open(path, 'rb') as f:
        b64 = base64.b64encode(f.read()).decode('ascii')
    return f"data:{mime};base64,{b64}"


def _find_headless_browser() -> str:
    candidates = [
        r'C:\Program Files\Google\Chrome\Application\chrome.exe',
        r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
        r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
        r'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
        shutil.which('google-chrome') or '',
        shutil.which('chromium') or '',
        shutil.which('chromium-browser') or '',
        shutil.which('microsoft-edge') or '',
    ]
    for c in candidates:
        if c and os.path.exists(c):
            return c
    raise RuntimeError('No headless Chromium/Chrome/Edge browser found for Bengali PDF rendering.')


def render_vds_pdf(
    *,
    certificate_no: str,
    issue_date,
    vendor,
    tx_list: list,
    total_supply_amount: Decimal,
    total_vat_amount: Decimal,
    total_vds_deducted: Decimal,
    challan=None,
    withholder_name: str = '',
    withholder_address: str = '',
    withholder_bin: str = '',
    signatory_name: str = '',
    signatory_designation: str = '',
    template: VdsTemplate | None = None,
) -> bytes:
    """Render Mushak-6.6 VDS Certificate PDF with its own VdsTemplate (center logo, signature, footer logo)."""
    tpl = template or VdsTemplate.get_active()
    center_uri = _file_to_data_uri(tpl.center_logo)
    sig_uri = _file_to_data_uri(tpl.signature_seal_image)
    footer_logo_uri = _file_to_data_uri(tpl.footer_logo)

    row_count = len(tx_list) if tx_list else 1
    e = html.escape
    fmap = resolve_vds_mapping(tpl)
    supplier_name_val = getattr(vendor, fmap['supplier_name'], '') or vendor.vendor_name
    supplier_bin_val = getattr(vendor, fmap['supplier_bin'], '') or '-'
    supply_field = fmap['supply_value']
    vat_field = fmap['vat_amount']
    vds_field = fmap['vds_deducted']

    effective_challan = challan or (
        next((tx.vds_challan for tx in tx_list if getattr(tx, 'vds_challan', None)), None)
        if tx_list
        else None
    )
    if tx_list:
        tx_rows_html = []
        for idx, tx in enumerate(tx_list):
            if idx == 0:
                left_cells = (
                    f'<td rowspan="{row_count}" class="c">1</td>'
                    f'<td rowspan="{row_count}" class="c">{e(supplier_name_val)}</td>'
                    f'<td rowspan="{row_count}" class="c">{e(supplier_bin_val)}</td>'
                    f'<td rowspan="{row_count}" class="c">{e(effective_challan.challan_number if effective_challan else "-")}</td>'
                    f'<td rowspan="{row_count}" class="c">{e(effective_challan.challan_date.strftime("%d-%m-%Y") if effective_challan else "-")}</td>'
                )
            else:
                left_cells = ''
            supply_val = getattr(tx, supply_field, Decimal('0.00')) or Decimal('0.00')
            vat_val = getattr(tx, vat_field, Decimal('0.00')) or Decimal('0.00')
            vds_val = getattr(tx, vds_field, Decimal('0.00')) or Decimal('0.00')
            tx_rows_html.append(
                f'<tr>{left_cells}'
                f'<td class="r">{_fmt_tk(supply_val)}</td>'
                f'<td class="r">{_fmt_tk(vat_val)}</td>'
                f'<td class="r">{_fmt_tk(vds_val)}</td></tr>'
            )
        body_rows = '\n'.join(tx_rows_html)
    else:
        body_rows = (
            f'<tr>'
            f'<td class="c">1</td>'
            f'<td class="c">{e(supplier_name_val)}</td>'
            f'<td class="c">{e(supplier_bin_val)}</td>'
            f'<td class="c">{e(challan.challan_number if challan else "-")}</td>'
            f'<td class="c">{e(challan.challan_date.strftime("%d-%m-%Y") if challan else "-")}</td>'
            f'<td class="r">0</td><td class="r">0</td><td class="r">0</td>'
            f'</tr>'
        )

    challan_note = (
        f"Challan No.: {e(challan.challan_number)} Challan Date: {e(challan.challan_date.strftime('%d-%m-%y'))}, "
        f"Challan Amount {_fmt_tk(challan.challan_amount)}/-"
        if challan
        else 'Challan details not attached.'
    )

    if tpl.use_custom_logo_positions:
        overlays = []
        if center_uri:
            overlays.append(
                f'<img src="{center_uri}" style="position:fixed; left:{tpl.center_logo_x_mm}mm; top:{tpl.center_logo_y_mm}mm; '
                f'width:{tpl.center_logo_width_mm}mm; height:{tpl.center_logo_height_mm}mm; object-fit:contain;" />'
            )
        if sig_uri:
            overlays.append(
                f'<img src="{sig_uri}" style="position:fixed; left:{tpl.signature_x_mm}mm; top:{tpl.signature_y_mm}mm; '
                f'width:{tpl.signature_width_mm}mm; height:{tpl.signature_height_mm}mm; object-fit:contain;" />'
            )
        if footer_logo_uri:
            overlays.append(
                f'<img src="{footer_logo_uri}" style="position:fixed; left:{tpl.footer_logo_x_mm}mm; top:{tpl.footer_logo_y_mm}mm; '
                f'width:{tpl.footer_logo_width_mm}mm; height:{tpl.footer_logo_height_mm}mm; object-fit:contain;" />'
            )
        overlay_html = '\n'.join(overlays)
        center_logo_html = ''
        sig_html = ''
        footer_logo_html = ''
    else:
        overlay_html = ''
        center_logo_html = (
            f'<div class="center" style="margin-bottom:4px;"><img src="{center_uri}" style="max-height:{tpl.center_logo_height_mm}mm; object-fit:contain;" /></div>'
            if center_uri
            else ''
        )
        sig_html = f'<img src="{sig_uri}" style="max-height:52px; display:block; margin-bottom:2px;" />' if sig_uri else ''
        footer_logo_html = f'<img src="{footer_logo_uri}" style="max-height:36px; display:block; margin-top:4px;" />' if footer_logo_uri else ''

    html_doc = f"""<!DOCTYPE html>
<html lang="bn">
<head>
<meta charset="utf-8" />
<style>
  @page {{ size: A4; margin: 14mm 14mm 14mm 14mm; }}
  body {{
    font-family: "Nirmala UI", "Noto Sans Bengali", "SolaimanLipi", Arial, sans-serif;
    font-size: 11px;
    color: #000;
    line-height: 1.45;
    margin: 0;
  }}
  .top-box-wrap {{ display: flex; justify-content: flex-end; margin-bottom: 2px; }}
  .mushak-box {{
    border: 1px solid #000;
    padding: 2px 16px;
    font-weight: 700;
    font-size: 12px;
  }}
  .center {{ text-align: center; }}
  .bold {{ font-weight: 700; }}
  .meta-line {{ margin-top: 8px; font-size: 11px; }}
  .serial-row {{
    display: flex;
    justify-content: space-between;
    margin-top: 4px;
    margin-bottom: 8px;
    font-size: 11px;
  }}
  .cert-para {{
    text-align: justify;
    margin-bottom: 10px;
    font-size: 11px;
  }}
  table.vds {{
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 10.5px;
  }}
  table.vds th, table.vds td {{
    border: 1px solid #000;
    padding: 5px 5px;
    vertical-align: middle;
    word-wrap: break-word;
  }}
  table.vds th {{
    text-align: center;
    font-weight: 700;
  }}
  .c {{ text-align: center; }}
  .r {{ text-align: right; }}
  .spacer-row td {{ height: 145px; border-top: none; }}
  .total-row td {{ font-weight: 700; }}
  .footer-sign {{
    display: flex;
    margin-top: 16px;
    align-items: flex-start;
  }}
  .footer-left {{ width: 35%; font-size: 11px; }}
  .footer-right {{ width: 65%; padding-left: 16px; font-size: 11px; color: #1e293b; }}
  .footnote {{ margin-top: 12px; font-size: 10px; }}
  .note-en {{ margin-top: 6px; font-size: 10px; font-family: Arial, sans-serif; }}
</style>
</head>
<body>
  {overlay_html}
  <div class="top-box-wrap"><div class="mushak-box">{e(tpl.form_code)}</div></div>

  {center_logo_html}
  <div class="center bold" style="font-size:12px;">{e(tpl.govt_header)}</div>
  <div class="center" style="font-size:11.5px;">{e(tpl.nbr_header)}</div>
  <div class="center bold" style="font-size:12.5px; margin-top:4px;">{e(tpl.certificate_title)}</div>
  <div class="center" style="font-size:11px;">{e(tpl.rule_subtitle)}</div>
  <div class="center" style="margin-top:6px;">উৎসে কর কর্তনকারী সত্তার নাম : {e(withholder_name or tpl.withholder_name)}</div>
  <div class="center">উৎসে কর কর্তনকারী সত্তার ঠিকানা : {e(withholder_address or tpl.withholder_address)}</div>

  <div class="meta-line">উৎসে কর কর্তনকারী সত্তার বিআইএন (প্রযোজ্য ক্ষেত্রে ) : {e(withholder_bin or tpl.withholder_bin)}</div>
  <div class="serial-row">
    <div>উৎসে কর কর্তন সনদপত্র নং: &nbsp;&nbsp; {e(certificate_no)}</div>
    <div>জারির তারিখ : &nbsp;&nbsp; {e(issue_date.strftime('%d/%m/%Y'))}</div>
  </div>

  <div class="cert-para">{e(tpl.certification_body)}</div>

  <table class="vds">
    <colgroup>
      <col style="width:7%;" />
      <col style="width:17%;" />
      <col style="width:14%;" />
      <col style="width:16%;" />
      <col style="width:11%;" />
      <col style="width:12%;" />
      <col style="width:11%;" />
      <col style="width:12%;" />
    </colgroup>
    <thead>
      <tr>
        <th rowspan="2">ক্রমিক<br/>সংখ্যা</th>
        <th colspan="2">সরবরাহকারীর</th>
        <th colspan="2">সংশ্লিষ্ট কর চালানপত্র</th>
        <th rowspan="2">মোট সরবরাহ<br/>মূল্য*১ (টাকা)</th>
        <th rowspan="2">মুসকের পরিমাণ<br/>(টাকা)</th>
        <th rowspan="2">উৎসে কর্তনকৃত<br/>মুসকের পরিমাণ (টাকা)</th>
      </tr>
      <tr>
        <th>নাম</th>
        <th>বিআইএন</th>
        <th>নম্বর</th>
        <th>ইস্যুর তারিখ</th>
      </tr>
      <tr>
        <th>(১)</th><th>(২)</th><th>(৩)</th><th>(৪)</th><th>(৫)</th><th>(৬)</th><th>(৭)</th><th>(৮)</th>
      </tr>
    </thead>
    <tbody>
      {body_rows}
      <tr class="spacer-row">
        <td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td>
      </tr>
      <tr class="total-row">
        <td colspan="5"></td>
        <td class="r">{_fmt_tk(total_supply_amount)}</td>
        <td class="r">{_fmt_tk(total_vat_amount)}</td>
        <td class="r">{_fmt_tk(total_vds_deducted)}</td>
      </tr>
    </tbody>
  </table>

  <div class="footer-sign">
    <div class="footer-left">
      ক্ষমতাপ্রাপ্ত কর্মকর্তার স্বাক্ষর-<br/>
      নাম: ....
    </div>
    <div class="footer-right">
      {sig_html}
      <div class="bold">{e(signatory_name or tpl.signatory_name)}</div>
      <div>{e(signatory_designation or tpl.signatory_designation)}</div>
      {footer_logo_html}
    </div>
  </div>

  <div class="footnote">{e(tpl.footnote_text)}</div>
  <div class="note-en">
    Note: Tk. {_fmt_tk(total_vds_deducted)}/- (only) has been deducted as VAT Deduction at Source (VDS) and deposited to the Bangladesh Government Treasury.
    The relevant challan details are as follows accordingly: {challan_note}
  </div>
</body>
</html>"""

    browser = _find_headless_browser()
    with tempfile.TemporaryDirectory() as tmpdir:
        html_path = Path(tmpdir) / 'vds.html'
        pdf_path = Path(tmpdir) / 'vds.pdf'
        html_path.write_text(html_doc, encoding='utf-8')
        subprocess.run(
            [
                browser,
                '--headless',
                '--disable-gpu',
                '--no-sandbox',
                '--no-pdf-header-footer',
                f'--print-to-pdf={pdf_path}',
                html_path.as_uri(),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return pdf_path.read_bytes()


def generate_vds_certificate_pdf(cert: VdsCertificate) -> bytes:
    summary = get_vendor_vds_summary(cert.vendor, cert.period_type, cert.reporting_year, cert.period_value)
    return render_vds_pdf(
        certificate_no=cert.certificate_no,
        issue_date=cert.issue_date,
        vendor=cert.vendor,
        tx_list=list(summary['transactions']),
        total_supply_amount=cert.total_supply_amount,
        total_vat_amount=cert.total_vat_amount,
        total_vds_deducted=cert.total_vds_deducted,
        challan=cert.challan,
        withholder_name=cert.withholder_name,
        withholder_address=cert.withholder_address,
        withholder_bin=cert.withholder_bin,
        signatory_name=cert.signatory_name,
        signatory_designation=cert.signatory_designation,
        template=cert.template,
    )
