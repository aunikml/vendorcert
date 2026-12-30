import calendar
import html
import io
from datetime import date
from decimal import Decimal
from django.db.models import Q, Sum
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image

from aggregation.models import VendorTransaction
from organizations.models import Organization
from .models import S3TDSCertificate, Schedule3Template


_ONES = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
]
_TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']


def _int_to_words(n: int) -> str:
    if n == 0:
        return 'Zero'
    if n < 20:
        return _ONES[n]
    if n < 100:
        return f"{_TENS[n // 10]} {_ONES[n % 10]}".strip()
    if n < 1000:
        return f"{_ONES[n // 100]} Hundred {_int_to_words(n % 100)}".strip()
    if n < 1_000_000:
        return f"{_int_to_words(n // 1000)} Thousand {_int_to_words(n % 1000)}".strip()
    if n < 1_000_000_000:
        return f"{_int_to_words(n // 1_000_000)} Million {_int_to_words(n % 1_000_000)}".strip()
    return f"{_int_to_words(n // 1_000_000_000)} Billion {_int_to_words(n % 1_000_000_000)}".strip()


def amount_to_words(amount: Decimal) -> str:
    whole = int(round(amount))
    return f"{_int_to_words(whole)} only"


def _fmt_tk(val: Decimal) -> str:
    if val == val.to_integral_value():
        return f"{int(val):,}"
    return f"{val:,.2f}"


def get_period_date_range(period_type: str, reporting_year: int, period_value: int) -> tuple[date, date]:
    if period_type == S3TDSCertificate.PERIOD_MONTHLY:
        start_month = end_month = period_value
    elif period_type == S3TDSCertificate.PERIOD_QUARTERLY:
        start_month = (period_value - 1) * 3 + 1
        end_month = start_month + 2
    elif period_type == S3TDSCertificate.PERIOD_ANNUAL:
        start_month = 1
        end_month = 12
    else:
        start_month = 1 if period_value == 1 else 7
        end_month = 6 if period_value == 1 else 12

    last_day = calendar.monthrange(reporting_year, end_month)[1]
    return date(reporting_year, start_month, 1), date(reporting_year, end_month, last_day)


DEFAULT_S3_FIELD_MAPPING = {
    'payee_name': 'vendor_name',
    'payee_address': 'address',
    'payee_tin': 'tax_id',
    'details_of_payment': 'items',
    'amount_paid': 'total_bill_amount',
    'tax_deducted': 'tax_amount',
    'row_remarks': 'auto_tax_rate',
}

S3_FIELD_OPTIONS = {
    'payee_name': [
        ('vendor_name', 'Vendor Name (vendor.vendor_name)'),
        ('normalized_name', 'Normalized Name (vendor.normalized_name)'),
    ],
    'payee_address': [
        ('address', 'Vendor Address (vendor.address)'),
    ],
    'payee_tin': [
        ('tax_id', 'Tax ID / 12-digit TIN (vendor.tax_id)'),
        ('bin_id', 'BIN ID (vendor.bin_id)'),
        ('vendor_code', 'Vendor Code (vendor.vendor_code)'),
    ],
    'details_of_payment': [
        ('items', 'Description / Details (tx.items)'),
        ('remarks', 'Remarks (tx.remarks)'),
        ('budget_code', 'Budget Code (tx.budget_code)'),
    ],
    'amount_paid': [
        ('total_bill_amount', 'Total Bill Amount (tx.total_bill_amount)'),
        ('net_bill_without_toll', 'Net Bill without Toll (tx.net_bill_without_toll)'),
        ('net_amount', 'Net Amount (tx.net_amount)'),
        ('net_payment_by_bank', 'Net Payment by Bank (tx.net_payment_by_bank)'),
    ],
    'tax_deducted': [
        ('tax_amount', 'TAX Amount (tx.tax_amount)'),
        ('vat_amount', 'VAT Amount (tx.vat_amount)'),
    ],
    'row_remarks': [
        ('auto_tax_rate', 'Auto Tax % Rate (e.g. Tax deducted @ 5%)'),
        ('remarks', 'Transaction Remarks (tx.remarks)'),
        ('budget_code', 'Budget Code (tx.budget_code)'),
        ('items', 'Details / Description (tx.items)'),
    ],
}


def resolve_s3_mapping(template: Schedule3Template | None) -> dict[str, str]:
    raw = (template.field_mapping if template and isinstance(template.field_mapping, dict) else {}) or {}
    resolved = dict(DEFAULT_S3_FIELD_MAPPING)
    for key, options in S3_FIELD_OPTIONS.items():
        allowed = {opt[0] for opt in options}
        if raw.get(key) in allowed:
            resolved[key] = raw[key]
    return resolved


def get_vendor_tds_summary(
    vendor,
    period_type: str,
    reporting_year: int,
    period_value: int,
    template: Schedule3Template | None = None,
) -> dict:
    tpl = template or Schedule3Template.get_active()
    fmap = resolve_s3_mapping(tpl)
    period_from, period_to = get_period_date_range(period_type, reporting_year, period_value)
    months = list(range(period_from.month, period_to.month + 1))

    qs = VendorTransaction.objects.select_related('tds_challan', 'vds_challan').filter(vendor=vendor).filter(
        Q(payment_date__gte=period_from, payment_date__lte=period_to)
        | Q(payment_date__isnull=True, batch__reporting_year=reporting_year, batch__reporting_month__in=months)
    ).order_by('payment_date', 'source_row_number')

    paid_field = fmap['amount_paid']
    tax_field = fmap['tax_deducted']
    agg = qs.aggregate(
        total_amount_paid=Sum(paid_field),
        total_tax_deducted=Sum(tax_field),
    )
    total_paid = agg['total_amount_paid'] or Decimal('0.00')
    total_tax = agg['total_tax_deducted'] or Decimal('0.00')

    return {
        'period_from': period_from,
        'period_to': period_to,
        'transactions': qs,
        'transaction_count': qs.count(),
        'total_amount_paid': total_paid,
        'total_tax_deducted': total_tax,
        'amount_in_words': amount_to_words(total_tax),
    }


def _tin_checkbox_widget(has_tin: bool) -> Table:
    yes_mark = 'V' if has_tin else ''
    no_mark = '' if has_tin else 'V'
    t = Table(
        [['Yes', yes_mark, '', 'No', no_mark]],
        colWidths=[10 * mm, 6 * mm, 8 * mm, 8 * mm, 6 * mm],
        rowHeights=[5.5 * mm],
    )
    t.setStyle(TableStyle([
        ('FONTNAME', (0, 0), (-1, -1), 'Helvetica'),
        ('FONTNAME', (1, 0), (1, 0), 'Helvetica-Bold'),
        ('FONTNAME', (4, 0), (4, 0), 'Helvetica-Bold'),
        ('FONTSIZE', (0, 0), (-1, -1), 8.5),
        ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('BOX', (1, 0), (1, 0), 0.7, colors.black),
        ('BOX', (4, 0), (4, 0), 0.7, colors.black),
        ('LEFTPADDING', (0, 0), (-1, -1), 1),
        ('RIGHTPADDING', (0, 0), (-1, -1), 1),
        ('TOPPADDING', (0, 0), (-1, -1), 0),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 0),
    ]))
    return t


def _safe_image(image_field, max_w, max_h):
    if not image_field or not getattr(image_field, 'path', None):
        return ''
    try:
        return Image(image_field.path, width=max_w, height=max_h, kind='proportional')
    except Exception:
        return ''


def render_schedule3_pdf(
    *,
    serial_no: str,
    certificate_date,
    vendor,
    period_from,
    period_to,
    section_code: str,
    tx_list: list,
    total_tax_deducted: Decimal,
    amount_in_words: str,
    challan=None,
    signatory_name: str = 'Md. Masud Perves',
    signatory_designation: str = 'Deputy Manager, Finance & Accounts',
    withholder_id: str = '',
    signatory_contact: str = '',
    template: Schedule3Template | None = None,
) -> bytes:
    """Render Schedule 3 – Certificate of Deduction of Tax PDF matching the exact template."""
    tpl = template or Schedule3Template.get_active()
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=15 * mm,
        rightMargin=15 * mm,
        topMargin=12 * mm,
        bottomMargin=12 * mm,
    )

    org = Organization.get_settings()
    styles = getSampleStyleSheet()
    center_bold = ParagraphStyle(
        'CenterBold',
        parent=styles['Normal'],
        alignment=1,
        fontName='Helvetica-Bold',
        fontSize=10.5,
        spaceAfter=2,
    )
    center_sub = ParagraphStyle(
        'CenterSub',
        parent=styles['Normal'],
        alignment=1,
        fontName='Helvetica',
        fontSize=9.5,
        spaceAfter=2,
    )
    normal_sm = ParagraphStyle('NormalSm', parent=styles['Normal'], fontSize=8.5, leading=11)

    elements = []

    if not tpl.use_custom_logo_positions:
        left_img = _safe_image(tpl.left_logo or org.logo, tpl.left_logo_width_mm * mm, tpl.left_logo_height_mm * mm)
        right_img = _safe_image(tpl.right_logo, tpl.right_logo_width_mm * mm, tpl.right_logo_height_mm * mm)
        if left_img or right_img:
            logo_row = Table([[left_img, '', right_img]], colWidths=[45 * mm, 95 * mm, 40 * mm])
            logo_row.setStyle(TableStyle([
                ('ALIGN', (0, 0), (0, 0), 'LEFT'),
                ('ALIGN', (2, 0), (2, 0), 'RIGHT'),
                ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
                ('LEFTPADDING', (0, 0), (-1, -1), 0),
                ('RIGHTPADDING', (0, 0), (-1, -1), 0),
            ]))
            elements.append(logo_row)
            elements.append(Spacer(1, 2))
    else:
        elements.append(Spacer(1, 14))

    elements.extend([
        Paragraph(tpl.header_title, center_bold),
        Paragraph(tpl.header_subtitle, center_sub),
        Paragraph(tpl.certificate_title, center_bold),
        Spacer(1, 8),
    ])

    header_meta = Table(
        [[
            Paragraph(f"Serial No.: {serial_no}", normal_sm),
            Paragraph(f"Date: {certificate_date.strftime('%d-%m-%Y')}", normal_sm),
        ]],
        colWidths=[125 * mm, 55 * mm],
    )
    header_meta.setStyle(TableStyle([
        ('ALIGN', (1, 0), (1, 0), 'RIGHT'),
        ('LEFTPADDING', (0, 0), (-1, -1), 0),
        ('RIGHTPADDING', (0, 0), (-1, -1), 0),
    ]))
    elements.append(header_meta)
    elements.append(Spacer(1, 2))

    # Section 01 - 05 Payee Info
    fmap = resolve_s3_mapping(tpl)
    payee_name_val = getattr(vendor, fmap['payee_name'], '') or vendor.vendor_name
    payee_addr_val = getattr(vendor, fmap['payee_address'], '') or '-'
    payee_tin_val = getattr(vendor, fmap['payee_tin'], '') or ''
    has_tin = bool(str(payee_tin_val).strip())
    period_str = f"{period_from.strftime('%d %b %Y')}- {period_to.strftime('%d %b %Y')}"

    payee_rows = [
        ['01', 'Name of the payee', payee_name_val],
        ['02', 'Address of the payee', payee_addr_val],
        ['03', 'Whether payer has TIN', _tin_checkbox_widget(has_tin)],
        ['04', '12 digit TIN (if answer of 03 is Yes)', payee_tin_val or '-'],
        ['05', 'Paid for a Period [ From (date) - to (date)]', period_str],
    ]
    payee_table = Table(payee_rows, colWidths=[12 * mm, 76 * mm, 92 * mm])
    payee_table.setStyle(TableStyle([
        ('FONTNAME', (0, 0), (-1, -1), 'Helvetica'),
        ('FONTSIZE', (0, 0), (-1, -1), 8.5),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.black),
        ('ALIGN', (2, 0), (2, -1), 'CENTER'),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
    ]))
    elements.append(payee_table)
    elements.append(Spacer(1, 10))

    elements.append(Paragraph('06. Details of payment and the deduction of tax (Attach Table as Required)', normal_sm))
    elements.append(Spacer(1, 3))

    sec6_rows = [[
        'SL No.', 'Date of payment', 'Details of Payment', 'Section',
        'Amount Paid (Tk.)', 'Amount of tax\ndeducted (Tk.)', 'Remarks',
    ]]
    sec6_styles = [
        ('FONTNAME', (0, 0), (-1, -1), 'Helvetica'),
        ('FONTSIZE', (0, 0), (-1, -1), 8),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.black),
        ('ALIGN', (0, 0), (-1, 0), 'CENTER'),
        ('ALIGN', (0, 1), (0, -1), 'CENTER'),
        ('ALIGN', (4, 1), (5, -1), 'RIGHT'),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
    ]

    if tx_list:
        cell_sm = ParagraphStyle('CellSm', parent=styles['Normal'], fontName='Helvetica', fontSize=7.8, leading=9.5)
        cell_sm_c = ParagraphStyle('CellSmC', parent=cell_sm, alignment=1)
        details_field = fmap['details_of_payment']
        paid_field = fmap['amount_paid']
        tax_field = fmap['tax_deducted']
        remarks_mode = fmap['row_remarks']

        for idx, tx in enumerate(tx_list, start=1):
            p_date = tx.payment_date.strftime('%d-%m-%Y') if tx.payment_date else '-'
            details_val = str(getattr(tx, details_field, '') or 'Services')
            paid_val = getattr(tx, paid_field, Decimal('0.00')) or Decimal('0.00')
            tax_val = getattr(tx, tax_field, Decimal('0.00')) or Decimal('0.00')

            if remarks_mode == 'auto_tax_rate':
                if tx.tax_percentage is not None:
                    pct = f"Tax deducted @ {tx.tax_percentage:g}%"
                else:
                    pct = tx.remarks or '-'
            else:
                pct = str(getattr(tx, remarks_mode, '') or '-')

            row_sec = (getattr(tx, 'section_code', '') or '').strip() or section_code
            sec6_rows.append([
                str(idx),
                p_date,
                Paragraph(html.escape(details_val), cell_sm),
                Paragraph(html.escape(row_sec), cell_sm_c),
                _fmt_tk(paid_val),
                _fmt_tk(tax_val),
                Paragraph(html.escape(pct), cell_sm),
            ])
        if len(tx_list) > 1:
            dates = {tx.payment_date for tx in tx_list}
            items_set = {tx.items for tx in tx_list}
            if len(dates) == 1 and len(items_set) == 1:
                last_r = len(tx_list)
                for col_i in (0, 1, 2, 3, 6):
                    sec6_styles.append(('SPAN', (col_i, 1), (col_i, last_r)))
    else:
        sec6_rows.append(['1', '-', 'No transactions in period', section_code, '0', '0', '-'])

    sec6_table = Table(sec6_rows, colWidths=[10 * mm, 21 * mm, 52 * mm, 17 * mm, 24 * mm, 24 * mm, 32 * mm], repeatRows=1)
    sec6_table.setStyle(TableStyle(sec6_styles))
    elements.append(sec6_table)
    elements.append(Spacer(1, 10))

    sec7_heading_style = ParagraphStyle('Sec7Heading', parent=normal_sm, keepWithNext=True)
    elements.append(Paragraph('07. Payment of tax deducted at source to Government Treasury (Attach table as Applicable)', sec7_heading_style))
    elements.append(Spacer(1, 3))

    sec7_rows = [[
        'SL No.', 'Challan Number', 'Date of Challan', 'Name of the\nBank',
        'Amount mentioned\nin Challan (Tk.)', 'Amount related to this\ncertificate (Tk.)', 'Remarks',
    ]]
    tax_field = fmap['tax_deducted']
    has_linked_challans = bool(tx_list and not challan and any(getattr(tx, 'tds_challan_id', None) for tx in tx_list))

    if has_linked_challans:
        # Group transactions by their linked TreasuryChallan so each challan appears cleanly
        challan_groups = []
        group_map = {}
        for tx in tx_list:
            ch = getattr(tx, 'tds_challan', None)
            ch_key = ch.id if ch else None
            if ch_key not in group_map:
                group_map[ch_key] = {'challan': ch, 'tax_sum': Decimal('0.00')}
                challan_groups.append(group_map[ch_key])
            group_map[ch_key]['tax_sum'] += (getattr(tx, tax_field, Decimal('0.00')) or Decimal('0.00'))

        row_count = len(challan_groups)
        for sl_idx, grp in enumerate(challan_groups, start=1):
            ch = grp['challan']
            sec7_rows.append([
                str(sl_idx),
                ch.challan_number if ch else '-',
                ch.challan_date.strftime('%d-%m-%Y') if ch else '-',
                ch.bank_name if ch else '-',
                _fmt_tk(ch.challan_amount) if ch else '0',
                _fmt_tk(grp['tax_sum']),
                (ch.remarks or 'Deposited Duly') if ch else 'Deposited Duly',
            ])
        span_single_challan = False
    elif tx_list:
        row_count = len(tx_list)
        for idx, tx in enumerate(tx_list, start=1):
            tax_val = getattr(tx, tax_field, Decimal('0.00')) or Decimal('0.00')
            sec7_rows.append([
                '1' if idx == 1 else '',
                challan.challan_number if (idx == 1 and challan) else '',
                challan.challan_date.strftime('%d-%m-%Y') if (idx == 1 and challan) else '',
                challan.bank_name if (idx == 1 and challan) else '',
                _fmt_tk(challan.challan_amount) if (idx == 1 and challan) else '',
                _fmt_tk(tax_val),
                (challan.remarks if challan else 'Deposited Duly') if idx == 1 else '',
            ])
        span_single_challan = row_count > 1
    else:
        row_count = 1
        sec7_rows.append([
            '1',
            challan.challan_number if challan else '-',
            challan.challan_date.strftime('%d-%m-%Y') if challan else '-',
            challan.bank_name if challan else '-',
            _fmt_tk(challan.challan_amount) if challan else '0',
            _fmt_tk(total_tax_deducted),
            challan.remarks if challan else 'Deposited Duly',
        ])
        span_single_challan = False

    sec7_rows.append(['Total', '', '', '', '', _fmt_tk(total_tax_deducted), ''])
    sec7_rows.append([f"In words: {amount_in_words or amount_to_words(total_tax_deducted)}", '', '', '', '', '', ''])

    sec7_styles = [
        ('FONTNAME', (0, 0), (-1, -3), 'Helvetica'),
        ('FONTNAME', (0, -2), (-1, -1), 'Helvetica-Bold'),
        ('FONTSIZE', (0, 0), (-1, -1), 8),
        ('GRID', (0, 0), (-1, -1), 0.5, colors.black),
        ('ALIGN', (0, 0), (-1, 0), 'CENTER'),
        ('ALIGN', (0, 1), (0, row_count), 'CENTER'),
        ('ALIGN', (4, 1), (5, row_count + 1), 'RIGHT'),
        ('ALIGN', (0, -2), (4, -2), 'RIGHT'),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('SPAN', (0, -1), (-1, -1)),
        ('SPAN', (0, -2), (4, -2)),
        ('TOPPADDING', (0, 0), (-1, -1), 4),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 4),
    ]
    if span_single_challan:
        for col_i in (0, 1, 2, 3, 4, 6):
            sec7_styles.append(('SPAN', (col_i, 1), (col_i, row_count)))

    sec7_table = Table(sec7_rows, colWidths=[12 * mm, 30 * mm, 22 * mm, 22 * mm, 30 * mm, 34 * mm, 30 * mm], repeatRows=1)
    sec7_table.setStyle(TableStyle(sec7_styles))
    elements.append(sec7_table)
    elements.append(Spacer(1, 8))

    elements.append(
        Paragraph(
            tpl.footer_note,
            normal_sm,
        )
    )
    elements.append(Spacer(1, 4))
    elements.append(Paragraph(tpl.certification_text, normal_sm))
    elements.append(Spacer(1, 4))

    sig_img = '' if tpl.use_custom_logo_positions else _safe_image(
        tpl.signature_seal_image, tpl.signature_width_mm * mm, tpl.signature_height_mm * mm
    )

    footer_rows = [
        [Paragraph('Name of the person issuing the certificate', normal_sm), Paragraph('Signature & seal', normal_sm)],
        [Paragraph(signatory_name or tpl.signatory_name, normal_sm), sig_img],
        [Paragraph(f"Designation: {signatory_designation or tpl.signatory_designation}", normal_sm), ''],
        [Paragraph(f"Withholder Identification Number: {withholder_id or tpl.withholder_id or org.tax_id or '-'}", normal_sm), ''],
        [Paragraph(f"Phone & E-mail: {signatory_contact or tpl.signatory_contact or org.phone or '-'}", normal_sm), ''],
    ]
    footer_table = Table(footer_rows, colWidths=[96 * mm, 84 * mm])
    footer_table.setStyle(TableStyle([
        ('GRID', (0, 0), (0, -1), 0.5, colors.black),
        ('SPAN', (1, 1), (1, 4)),
        ('ALIGN', (1, 1), (1, 4), 'CENTER'),
        ('VALIGN', (0, 0), (-1, -1), 'TOP'),
        ('VALIGN', (1, 1), (1, 4), 'MIDDLE'),
        ('TOPPADDING', (0, 0), (-1, -1), 3),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 3),
    ]))
    elements.append(footer_table)

    def _draw_custom_positions(canvas, _doc):
        if not tpl.use_custom_logo_positions:
            return
        page_w, page_h = A4
        items = [
            (tpl.left_logo or org.logo, tpl.left_logo_x_mm, tpl.left_logo_y_mm, tpl.left_logo_width_mm, tpl.left_logo_height_mm),
            (tpl.right_logo, tpl.right_logo_x_mm, tpl.right_logo_y_mm, tpl.right_logo_width_mm, tpl.right_logo_height_mm),
            (tpl.signature_seal_image, tpl.signature_x_mm, tpl.signature_y_mm, tpl.signature_width_mm, tpl.signature_height_mm),
        ]
        for img_field, x_mm, y_mm, w_mm, h_mm in items:
            if img_field and getattr(img_field, 'path', None):
                try:
                    canvas.drawImage(
                        img_field.path,
                        x_mm * mm,
                        page_h - (y_mm + h_mm) * mm,
                        width=w_mm * mm,
                        height=h_mm * mm,
                        preserveAspectRatio=True,
                        mask='auto',
                    )
                except Exception:
                    pass

    doc.build(elements, onFirstPage=_draw_custom_positions)
    pdf_bytes = buffer.getvalue()
    buffer.close()
    return pdf_bytes


def generate_s3_tds_pdf(cert: S3TDSCertificate) -> bytes:
    summary = get_vendor_tds_summary(cert.vendor, cert.period_type, cert.reporting_year, cert.period_value)
    return render_schedule3_pdf(
        serial_no=cert.serial_no,
        certificate_date=cert.certificate_date,
        vendor=cert.vendor,
        period_from=cert.period_from,
        period_to=cert.period_to,
        section_code=cert.section_code,
        tx_list=list(summary['transactions']),
        total_tax_deducted=cert.total_tax_deducted,
        amount_in_words=cert.amount_in_words,
        challan=cert.challan,
        signatory_name=cert.signatory_name,
        signatory_designation=cert.signatory_designation,
        withholder_id=cert.withholder_id,
        signatory_contact=cert.signatory_contact,
        template=cert.template,
    )
