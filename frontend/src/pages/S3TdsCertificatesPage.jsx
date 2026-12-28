import React, { useEffect, useState, useCallback } from 'react';
import {
  Box,
  Card,
  CardContent,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  TextField,
  MenuItem,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Grid,
  Typography,
  Divider,
  Alert,
  CircularProgress,
  Chip,
} from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { AddOutlined, PictureAsPdfOutlined, AccountBalanceOutlined, SettingsOutlined } from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import { MONTH_NAMES, formatCurrency } from '../utils/format';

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

export default function S3TdsCertificatesPage() {
  const now = new Date();
  const [certs, setCerts] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [challans, setChallans] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create Certificate Dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [vendorId, setVendorId] = useState('');
  const [periodType, setPeriodType] = useState('monthly');
  const [reportingYear, setReportingYear] = useState(now.getFullYear());
  const [periodValue, setPeriodValue] = useState(now.getMonth() + 1);
  const [sectionCode, setSectionCode] = useState('U/S - 90');
  const [challanId, setChallanId] = useState('');
  const [signatoryName, setSignatoryName] = useState('Md. Masud Perves');
  const [signatoryDesignation, setSignatoryDesignation] = useState('Deputy Manager, Finance & Accounts');
  const [withholderId, setWithholderId] = useState('198063648585');
  const [signatoryContact, setSignatoryContact] = useState('02-58812791, 01759325385');
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Create Challan Dialog
  const [challanOpen, setChallanOpen] = useState(false);
  const [newChallanNo, setNewChallanNo] = useState('');
  const [newChallanDate, setNewChallanDate] = useState(now.toISOString().slice(0, 10));
  const [newBankName, setNewBankName] = useState('BRAC');
  const [newChallanAmt, setNewChallanAmt] = useState('');

  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/s3-tds/certificates/', {
        params: { page: page + 1, search: search.trim() || undefined },
      });
      setCerts(res.data.results || []);
      setCount(res.data.count || 0);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load Schedule 3 TDS certificates.'));
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  const fetchLookups = useCallback(async () => {
    try {
      const [vRes, cRes] = await Promise.all([
        apiClient.get('/vendors/', { params: { page_size: 200 } }),
        apiClient.get('/s3-tds/challans/', { params: { page_size: 200 } }),
      ]);
      setVendors(vRes.data.results || []);
      setChallans(cRes.data.results || []);
    } catch {
      // Handled on action
    }
  }, []);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useEffect(() => {
    fetchLookups();
  }, [fetchLookups]);

  useEffect(() => {
    if (!createOpen || !vendorId || !reportingYear || !periodValue) {
      setPreview(null);
      return;
    }
    let active = true;
    setPreviewLoading(true);
    apiClient
      .get('/s3-tds/certificates/preview/', {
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
  }, [createOpen, vendorId, periodType, reportingYear, periodValue]);

  const periodOptions =
    periodType === 'monthly'
      ? MONTH_NAMES.map((m, idx) => ({ value: idx + 1, label: m }))
      : periodType === 'quarterly'
        ? QUARTERS
        : HALF_YEARS;

  const handleCreateCertificate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiClient.post('/s3-tds/certificates/', {
        vendor: Number(vendorId),
        period_type: periodType,
        reporting_year: Number(reportingYear),
        period_value: Number(periodValue),
        section_code: sectionCode.trim(),
        challan: challanId ? Number(challanId) : null,
        signatory_name: signatoryName.trim(),
        signatory_designation: signatoryDesignation.trim(),
        withholder_id: withholderId.trim(),
        signatory_contact: signatoryContact.trim(),
      });
      notify(`Schedule 3 Certificate ${res.data.serial_no} generated.`, 'success');
      setCreateOpen(false);
      fetchList();
    } catch (err) {
      notify(extractApiError(err, 'Failed to generate Schedule 3 certificate.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateChallan = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/s3-tds/challans/', {
        challan_number: newChallanNo.trim(),
        challan_date: newChallanDate,
        bank_name: newBankName.trim(),
        challan_amount: newChallanAmt || '0.00',
      });
      notify(`Treasury Challan ${res.data.challan_number} saved.`, 'success');
      setChallanOpen(false);
      setNewChallanNo('');
      setNewChallanAmt('');
      fetchLookups();
    } catch (err) {
      notify(extractApiError(err, 'Failed to save Treasury Challan.'), 'error');
    }
  };

  const handleDownloadPdf = async (cert) => {
    try {
      const res = await apiClient.get(`/s3-tds/certificates/${cert.id}/download/`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${cert.serial_no.replaceAll('/', '_')}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      notify(extractApiError(err, 'Failed to download Schedule 3 PDF.'), 'error');
    }
  };

  return (
    <Box>
      <PageHeader
        title="Schedule 3 — TDS Certificates"
        subtitle="Generate official Schedule 3 Certificates of Deduction of Tax from database transactions"
        actions={
          <>
            {hasPermission('S3_TDS.view_schedule3template') && (
              <Button variant="outlined" startIcon={<SettingsOutlined />} onClick={() => navigate('/s3-tds/template')}>
                Edit Template & Logos
              </Button>
            )}
            {hasPermission('S3_TDS.add_treasurychallan') && (
              <Button variant="outlined" startIcon={<AccountBalanceOutlined />} onClick={() => setChallanOpen(true)}>
                Add Treasury Challan
              </Button>
            )}
            {hasPermission('S3_TDS.add_s3tdscertificate') && (
              <Button variant="contained" startIcon={<AddOutlined />} onClick={() => setCreateOpen(true)}>
                Generate Schedule 3
              </Button>
            )}
          </>
        }
      />

      <Card sx={{ mb: 3 }}>
        <CardContent>
          <TextField
            label="Search serial no., vendor, TIN, or BIN ID"
            size="small"
            value={search}
            onChange={(e) => {
              setPage(0);
              setSearch(e.target.value);
            }}
            sx={{ minWidth: 320 }}
          />
        </CardContent>
      </Card>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Card>
        {loading ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <CircularProgress />
          </Box>
        ) : certs.length === 0 ? (
          <EmptyState
            title="No Schedule 3 TDS certificates yet"
            description="Select a vendor and period to generate a Schedule 3 Certificate of Deduction of Tax."
            actionLabel={hasPermission('S3_TDS.add_s3tdscertificate') ? 'Generate Schedule 3' : undefined}
            onAction={() => setCreateOpen(true)}
          />
        ) : (
          <>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Serial No.</TableCell>
                    <TableCell>Payee (Vendor)</TableCell>
                    <TableCell>TIN / BIN ID</TableCell>
                    <TableCell>Period</TableCell>
                    <TableCell>Challan</TableCell>
                    <TableCell align="right">Amount Paid</TableCell>
                    <TableCell align="right">Tax Deducted</TableCell>
                    <TableCell align="right">PDF</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {certs.map((c) => (
                    <TableRow key={c.id} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{c.serial_no}</TableCell>
                      <TableCell>{c.vendor_name}</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>
                        {c.vendor_tax_id || '-'} / {c.vendor_bin_id || '-'}
                      </TableCell>
                      <TableCell>
                        <Chip label={c.period_type_display} size="small" variant="outlined" sx={{ mr: 1 }} />
                        {c.period_from} to {c.period_to}
                      </TableCell>
                      <TableCell>{c.challan_number || '-'}</TableCell>
                      <TableCell align="right">{formatCurrency(c.total_amount_paid)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600 }}>
                        {formatCurrency(c.total_tax_deducted)}
                      </TableCell>
                      <TableCell align="right">
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<PictureAsPdfOutlined />}
                          onClick={() => handleDownloadPdf(c)}
                        >
                          Download PDF
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <TablePagination
              component="div"
              count={count}
              page={page}
              onPageChange={(_, newPage) => setPage(newPage)}
              rowsPerPage={25}
              rowsPerPageOptions={[25]}
            />
          </>
        )}
      </Card>

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>Generate Schedule 3 — Certificate of Deduction of Tax</DialogTitle>
        <form onSubmit={handleCreateCertificate}>
          <DialogContent>
            <Grid container spacing={2} sx={{ mt: 0.25 }}>
              <Grid item xs={12} sm={6}>
                <TextField
                  select
                  label="Payee (Vendor)"
                  fullWidth
                  required
                  value={vendorId}
                  onChange={(e) => setVendorId(e.target.value)}
                >
                  {vendors.map((v) => (
                    <MenuItem key={v.id} value={v.id}>
                      {v.vendor_code} — {v.vendor_name}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  select
                  label="Government Treasury Challan"
                  fullWidth
                  value={challanId}
                  onChange={(e) => setChallanId(e.target.value)}
                >
                  <MenuItem value="">None</MenuItem>
                  {challans.map((ch) => (
                    <MenuItem key={ch.id} value={ch.id}>
                      {ch.challan_number} ({ch.bank_name} • {ch.challan_date})
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>

              <Grid item xs={12} sm={3}>
                <TextField
                  select
                  label="Period Type"
                  fullWidth
                  value={periodType}
                  onChange={(e) => {
                    setPeriodType(e.target.value);
                    setPeriodValue(1);
                  }}
                >
                  {PERIOD_TYPES.map((pt) => (
                    <MenuItem key={pt.value} value={pt.value}>
                      {pt.label}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={3}>
                <TextField
                  select
                  label="Period"
                  fullWidth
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
              <Grid item xs={12} sm={3}>
                <TextField
                  label="Year"
                  type="number"
                  fullWidth
                  value={reportingYear}
                  onChange={(e) => setReportingYear(e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={3}>
                <TextField
                  label="Section"
                  fullWidth
                  value={sectionCode}
                  onChange={(e) => setSectionCode(e.target.value)}
                />
              </Grid>

              <Grid item xs={12}>
                <Box sx={{ p: 2, borderRadius: 2, backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    Database TDS Summary (Auto-Calculated from Vendor Transactions)
                  </Typography>
                  {previewLoading ? (
                    <CircularProgress size={20} />
                  ) : preview ? (
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
                      <Typography variant="body2">
                        Payee: <b>{preview.vendor_name}</b> | TIN: <b>{preview.vendor_tax_id || '-'}</b> | BIN:{' '}
                        <b>{preview.vendor_bin_id || '-'}</b>
                      </Typography>
                      <Typography variant="body2">
                        Period: <b>{preview.period_from} – {preview.period_to}</b> ({preview.transaction_count} transactions)
                      </Typography>
                      <Divider sx={{ my: 0.75 }} />
                      <Typography variant="body2">
                        Total Amount Paid: <b>{formatCurrency(preview.total_amount_paid)}</b> | Total Tax Deducted:{' '}
                        <b>{formatCurrency(preview.total_tax_deducted)}</b>
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        In words: {preview.amount_in_words}
                      </Typography>
                    </Box>
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      Select a vendor and period to load Schedule 3 TDS figures from the database.
                    </Typography>
                  )}
                </Box>
              </Grid>

              <Grid item xs={12} sm={6}>
                <TextField
                  label="Issuing Person Name"
                  fullWidth
                  value={signatoryName}
                  onChange={(e) => setSignatoryName(e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Designation"
                  fullWidth
                  value={signatoryDesignation}
                  onChange={(e) => setSignatoryDesignation(e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Withholder Identification Number"
                  fullWidth
                  value={withholderId}
                  onChange={(e) => setWithholderId(e.target.value)}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Phone & E-mail"
                  fullWidth
                  value={signatoryContact}
                  onChange={(e) => setSignatoryContact(e.target.value)}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setCreateOpen(false)} color="inherit">
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={saving || !vendorId}>
              {saving ? 'Generating...' : 'Generate Schedule 3 PDF'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={challanOpen} onClose={() => setChallanOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Add Government Treasury Challan</DialogTitle>
        <form onSubmit={handleCreateChallan}>
          <DialogContent>
            <TextField
              label="Challan Number"
              fullWidth
              required
              margin="normal"
              value={newChallanNo}
              onChange={(e) => setNewChallanNo(e.target.value)}
            />
            <TextField
              label="Date of Challan"
              type="date"
              fullWidth
              required
              margin="normal"
              InputLabelProps={{ shrink: true }}
              value={newChallanDate}
              onChange={(e) => setNewChallanDate(e.target.value)}
            />
            <TextField
              label="Name of the Bank"
              fullWidth
              required
              margin="normal"
              value={newBankName}
              onChange={(e) => setNewBankName(e.target.value)}
            />
            <TextField
              label="Amount mentioned in Challan (Tk.)"
              type="number"
              fullWidth
              required
              margin="normal"
              inputProps={{ step: '0.01', min: '0' }}
              value={newChallanAmt}
              onChange={(e) => setNewChallanAmt(e.target.value)}
            />
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setChallanOpen(false)} color="inherit">
              Cancel
            </Button>
            <Button type="submit" variant="contained">
              Save Challan
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
}
