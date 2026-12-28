import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Grid,
  TextField,
  MenuItem,
  Button,
  Alert,
  Box,
  Typography,
  Divider,
  CircularProgress,
  Chip,
} from '@mui/material';
import apiClient, { extractApiError } from '../api/client';
import { useNotification } from '../context/NotificationContext';
import { MONTH_NAMES, formatCurrency } from '../utils/format';

const CERTIFICATE_TYPES = [
  { value: 's3_tds', label: 'Schedule 3 — Certificate of Deduction of Tax (TDS)' },
  { value: 'vendor_financial', label: 'Vendor Financial Certificate (Monthly / Qtr / Half-Yr)' },
];

const PERIOD_TYPES = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'half_yearly', label: 'Half-Yearly' },
];

const QUARTERS = [
  { value: 1, label: 'Q1 (Jan - Mar)' },
  { value: 2, label: 'Q2 (Apr - Jun)' },
  { value: 3, label: 'Q3 (Jul - Sep)' },
  { value: 4, label: 'Q4 (Oct - Dec)' },
];

const HALF_YEARS = [
  { value: 1, label: 'H1 (Jan - Jun)' },
  { value: 2, label: 'H2 (Jul - Dec)' },
];

export default function CreateCertificateDialog({
  open,
  onClose,
  preselectedVendor = null,
  vendors = [],
  onCreated,
}) {
  const now = new Date();
  const [certType, setCertType] = useState('s3_tds');
  const [vendorId, setVendorId] = useState('');
  const [periodType, setPeriodType] = useState('monthly');
  const [reportingYear, setReportingYear] = useState(now.getFullYear());
  const [periodValue, setPeriodValue] = useState(now.getMonth() + 1);
  const [financialYear, setFinancialYear] = useState(`${now.getFullYear()}-${now.getFullYear() + 1}`);
  const [sectionCode, setSectionCode] = useState('U/S - 90');
  const [challanId, setChallanId] = useState('');
  const [challans, setChallans] = useState([]);
  const [remarks, setRemarks] = useState('');
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const { notify } = useNotification();

  useEffect(() => {
    if (open) {
      const targetVendor = preselectedVendor || vendors.find((v) => v.id === Number(vendorId));
      const defaultYear = targetVendor?.latest_transaction_year || now.getFullYear();
      const defaultMonth = targetVendor?.latest_transaction_month || (now.getMonth() + 1);
      setVendorId(preselectedVendor ? preselectedVendor.id : '');
      setCertType('s3_tds');
      setPeriodType('monthly');
      setReportingYear(defaultYear);
      setPeriodValue(defaultMonth);
      setRemarks('');
      setPreview(null);
      setError('');
      apiClient
        .get('/s3-tds/challans/', { params: { page_size: 100 } })
        .then((res) => setChallans(res.data.results || []))
        .catch(() => {});
    }
  }, [open, preselectedVendor]);

  useEffect(() => {
    if (!open || !vendorId || !reportingYear || !periodValue) {
      setPreview(null);
      return;
    }
    let active = true;
    setPreviewLoading(true);
    const endpoint = certType === 's3_tds' ? '/s3-tds/certificates/preview/' : '/certificates/preview/';
    apiClient
      .get(endpoint, {
        params: {
          vendor: vendorId,
          period_type: periodType,
          reporting_year: reportingYear,
          period_value: periodValue,
        },
      })
      .then((res) => {
        if (active) setPreview(res.data);
      })
      .catch(() => {
        if (active) setPreview(null);
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, certType, vendorId, periodType, reportingYear, periodValue]);

  const handlePeriodTypeChange = (nextType) => {
    setPeriodType(nextType);
    setPeriodValue(1);
  };

  const periodOptions =
    periodType === 'monthly'
      ? MONTH_NAMES.map((m, idx) => ({ value: idx + 1, label: m }))
      : periodType === 'quarterly'
        ? QUARTERS
        : HALF_YEARS;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!vendorId) {
      setError('Please select a vendor.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      if (certType === 's3_tds') {
        const res = await apiClient.post('/s3-tds/certificates/', {
          vendor: Number(vendorId),
          period_type: periodType,
          reporting_year: Number(reportingYear),
          period_value: Number(periodValue),
          section_code: sectionCode.trim() || 'U/S - 90',
          challan: challanId ? Number(challanId) : null,
        });
        notify(`Schedule 3 Certificate ${res.data.serial_no} generated.`, 'success');
        if (onCreated) onCreated(res.data, 's3_tds');
      } else {
        const res = await apiClient.post('/certificates/', {
          vendor: Number(vendorId),
          period_type: periodType,
          reporting_year: Number(reportingYear),
          period_value: Number(periodValue),
          financial_year: financialYear.trim(),
          remarks: remarks.trim(),
        });
        notify(`Certificate ${res.data.certificate_number} generated.`, 'success');
        if (onCreated) onCreated(res.data, 'vendor_financial');
      }
      onClose();
    } catch (err) {
      setError(extractApiError(err, 'Failed to generate certificate.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontWeight: 600 }}>
        {preselectedVendor
          ? `Generate Certificate — ${preselectedVendor.vendor_name}`
          : 'Generate Vendor Certificate'}
      </DialogTitle>
      <form onSubmit={handleSubmit}>
        <DialogContent>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          <Grid container spacing={2} sx={{ mt: 0.25 }}>
            <Grid item xs={12}>
              <TextField
                select
                label="Certificate Type"
                fullWidth
                required
                value={certType}
                onChange={(e) => setCertType(e.target.value)}
              >
                {CERTIFICATE_TYPES.map((ct) => (
                  <MenuItem key={ct.value} value={ct.value}>
                    {ct.label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>

            {!preselectedVendor && (
              <Grid item xs={12}>
                <TextField
                  select
                  label="Select Vendor"
                  fullWidth
                  required
                  value={vendorId}
                  onChange={(e) => setVendorId(e.target.value)}
                >
                  <MenuItem value="">Select a vendor</MenuItem>
                  {vendors.map((v) => (
                    <MenuItem key={v.id} value={v.id}>
                      {v.vendor_code} — {v.vendor_name} {v.bin_id ? `(BIN: ${v.bin_id})` : ''}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
            )}

            <Grid item xs={12} sm={4}>
              <TextField
                select
                label="Period Type"
                fullWidth
                required
                value={periodType}
                onChange={(e) => handlePeriodTypeChange(e.target.value)}
              >
                {PERIOD_TYPES.map((pt) => (
                  <MenuItem key={pt.value} value={pt.value}>
                    {pt.label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>

            <Grid item xs={12} sm={4}>
              <TextField
                select
                label={periodType === 'monthly' ? 'Month' : periodType === 'quarterly' ? 'Quarter' : 'Half-Year'}
                fullWidth
                required
                value={periodValue}
                onChange={(e) => setPeriodValue(Number(e.target.value))}
              >
                {periodOptions.map((opt) => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>

            <Grid item xs={12} sm={4}>
              <TextField
                label="Year"
                type="number"
                fullWidth
                required
                value={reportingYear}
                onChange={(e) => setReportingYear(e.target.value)}
                inputProps={{ min: 2000, max: 2100 }}
              />
            </Grid>

            {certType === 's3_tds' ? (
              <>
                <Grid item xs={12} sm={5}>
                  <TextField
                    label="Section"
                    fullWidth
                    value={sectionCode}
                    onChange={(e) => setSectionCode(e.target.value)}
                  />
                </Grid>
                <Grid item xs={12} sm={7}>
                  <TextField
                    select
                    label="Treasury Challan"
                    fullWidth
                    value={challanId}
                    onChange={(e) => setChallanId(e.target.value)}
                  >
                    <MenuItem value="">None</MenuItem>
                    {challans.map((ch) => (
                      <MenuItem key={ch.id} value={ch.id}>
                        {ch.challan_number} ({ch.bank_name})
                      </MenuItem>
                    ))}
                  </TextField>
                </Grid>
              </>
            ) : (
              <>
                <Grid item xs={12}>
                  <TextField
                    label="Financial Year"
                    fullWidth
                    value={financialYear}
                    onChange={(e) => setFinancialYear(e.target.value)}
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    label="Remarks (optional)"
                    fullWidth
                    multiline
                    rows={2}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                  />
                </Grid>
              </>
            )}

            <Grid item xs={12}>
              <Box
                sx={{
                  p: 2,
                  borderRadius: 2,
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                }}
              >
                <Typography variant="subtitle2" sx={{ mb: 1 }}>
                  Database Financial Summary (Auto-Calculated)
                </Typography>
                {previewLoading ? (
                  <Box sx={{ py: 2, textAlign: 'center' }}>
                    <CircularProgress size={22} />
                  </Box>
                ) : preview ? (
                  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <Typography variant="body2">BIN ID / TIN</Typography>
                      <Typography variant="body2" fontWeight={600}>
                        {preview.vendor_bin_id || '-'} / {preview.vendor_tax_id || '-'}
                      </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <Typography variant="body2">Matching Transactions</Typography>
                      <Typography variant="body2" fontWeight={600}>
                        {preview.transaction_count}
                      </Typography>
                    </Box>
                    {preview.transaction_count === 0 && preview.available_periods?.length > 0 && (
                      <Alert severity="warning" sx={{ mt: 1 }}>
                        <Typography variant="caption" sx={{ display: 'block', mb: 0.75 }}>
                          No transactions in this period. Click an available month to load values:
                        </Typography>
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                          {preview.available_periods.map((p) => (
                            <Chip
                              key={`${p.year}-${p.month}`}
                              size="small"
                              color="primary"
                              variant="outlined"
                              label={`${MONTH_NAMES[p.month - 1]} ${p.year} (${p.count})`}
                              onClick={() => {
                                setPeriodType('monthly');
                                setReportingYear(p.year);
                                setPeriodValue(p.month);
                              }}
                            />
                          ))}
                        </Box>
                      </Alert>
                    )}
                    <Divider sx={{ my: 0.5 }} />
                    {certType === 's3_tds' ? (
                      <>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                          <Typography variant="body2">Total Amount Paid</Typography>
                          <Typography variant="body2" fontWeight={600}>
                            {formatCurrency(preview.total_amount_paid)}
                          </Typography>
                        </Box>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                          <Typography variant="body2" fontWeight={600} color="primary.main">
                            Total Tax Deducted
                          </Typography>
                          <Typography variant="body2" fontWeight={700} color="primary.main">
                            {formatCurrency(preview.total_tax_deducted)}
                          </Typography>
                        </Box>
                        <Typography variant="caption" color="text.secondary">
                          In words: {preview.amount_in_words}
                        </Typography>
                      </>
                    ) : (
                      <>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                          <Typography variant="body2">Total Bill Amount</Typography>
                          <Typography variant="body2" fontWeight={600}>
                            {formatCurrency(preview.total_bill_amount)}
                          </Typography>
                        </Box>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                          <Typography variant="body2">Total VAT / TAX</Typography>
                          <Typography variant="body2" fontWeight={600}>
                            {formatCurrency(preview.total_vat)} / {formatCurrency(preview.total_tax)}
                          </Typography>
                        </Box>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                          <Typography variant="body2" fontWeight={600} color="primary.main">
                            Net Payment by Bank
                          </Typography>
                          <Typography variant="body2" fontWeight={700} color="primary.main">
                            {formatCurrency(preview.total_net_payment_by_bank)}
                          </Typography>
                        </Box>
                      </>
                    )}
                  </Box>
                ) : (
                  <Typography variant="body2" color="text.secondary">
                    Select a vendor and period to load database totals.
                  </Typography>
                )}
              </Box>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={onClose} disabled={saving} color="inherit">
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={saving || !vendorId}>
            {saving ? 'Generating...' : 'Generate Certificate'}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
