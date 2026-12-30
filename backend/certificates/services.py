from decimal import Decimal
from django.db.models import Q, Sum
from aggregation.models import VendorTransaction
from S3_TDS.models import TreasuryChallan
from S3_TDS.services import get_vendor_tds_summary, render_schedule3_pdf, amount_to_words
from .models import IssuedCertificate


def get_period_months(period_type: str, period_value: int) -> list[int]:
    if period_type == IssuedCertificate.PERIOD_MONTHLY:
        return [period_value]
    if period_type == IssuedCertificate.PERIOD_QUARTERLY:
        start = (period_value - 1) * 3 + 1
        return [start, start + 1, start + 2]
    if period_type == IssuedCertificate.PERIOD_HALF_YEARLY:
        return [1, 2, 3, 4, 5, 6] if period_value == 1 else [7, 8, 9, 10, 11, 12]
    if period_type == IssuedCertificate.PERIOD_ANNUAL:
        return list(range(1, 13))
    return []


def calculate_vendor_period_totals(vendor, period_type: str, reporting_year: int, period_value: int) -> dict:
    """Aggregate vendor financial totals directly from VendorTransaction rows in the database."""
    months = get_period_months(period_type, period_value)
    qs = VendorTransaction.objects.filter(vendor=vendor).filter(
        Q(payment_date__year=reporting_year, payment_date__month__in=months)
        | Q(payment_date__isnull=True, batch__reporting_year=reporting_year, batch__reporting_month__in=months)
    )
    agg = qs.aggregate(
        total_bill_amount=Sum('total_bill_amount'),
        total_vat=Sum('vat_amount'),
        total_tax=Sum('tax_amount'),
        total_net_amount=Sum('net_amount'),
        total_net_payment_by_bank=Sum('net_payment_by_bank'),
    )
    return {
        'transaction_count': qs.count(),
        'total_bill_amount': agg['total_bill_amount'] or Decimal('0.00'),
        'total_vat': agg['total_vat'] or Decimal('0.00'),
        'total_tax': agg['total_tax'] or Decimal('0.00'),
        'total_net_amount': agg['total_net_amount'] or Decimal('0.00'),
        'total_net_payment_by_bank': agg['total_net_payment_by_bank'] or Decimal('0.00'),
    }


def generate_certificate_pdf(cert: IssuedCertificate) -> bytes:
    """Render the official Schedule 3 PDF template for any IssuedCertificate."""
    summary = get_vendor_tds_summary(
        cert.vendor,
        cert.period_type,
        cert.reporting_year,
        cert.period_value,
    )
    challan = TreasuryChallan.objects.order_by('-challan_date', '-id').first()
    return render_schedule3_pdf(
        serial_no=cert.certificate_number,
        certificate_date=cert.issued_at.date(),
        vendor=cert.vendor,
        period_from=summary['period_from'],
        period_to=summary['period_to'],
        section_code='U/S - 90',
        tx_list=list(summary['transactions']),
        total_tax_deducted=cert.total_tax,
        amount_in_words=amount_to_words(cert.total_tax),
        challan=challan,
        signatory_name=cert.issued_by.full_name if cert.issued_by else 'Md. Masud Perves',
    )
