import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box,
  Card,
  CardContent,
  Grid,
  Typography,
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
  Alert,
  CircularProgress,
  Chip,
  Tabs,
  Tab,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  Tooltip,
} from '@mui/material';
import {
  ArrowBackOutlined,
  VerifiedOutlined,
  PictureAsPdfOutlined,
  AddOutlined,
  EditOutlined,
} from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';
import StatusChip from '../components/StatusChip';
import EmptyState from '../components/EmptyState';
import CreateCertificateDialog from '../components/CreateCertificateDialog';
import { MONTH_NAMES, formatCurrency } from '../utils/format';

const EMPTY_TX_FORM = {
  items: '',
  payment_date: new Date().toISOString().slice(0, 10),
  total_bill_amount: '',
  vat_percentage: '',
  vat_amount: '',
  tax_percentage: '',
  tax_amount: '',
  net_amount: '',
  net_payment_by_bank: '',
  budget_code: '',
  remarks: '',
};

const EMPTY_CHALLAN_FORM = {
  challan_number: '',
  challan_date: new Date().toISOString().slice(0, 10),
  bank_name: 'BRAC Bank Ltd.',
  challan_amount: '',
  remarks: '',
};

export default function VendorDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const [vendor, setVendor] = useState(null);
  const [tab, setTab] = useState(0);

  // Transactions state
  const [transactions, setTransactions] = useState([]);
  const [txSummary, setTxSummary] = useState(null);
  const [txCount, setTxCount] = useState(0);
  const [txPage, setTxPage] = useState(0);
  const [monthFilter, setMonthFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('2026');
  const [searchFilter, setSearchFilter] = useState('');
  const [txLoading, setTxLoading] = useState(true);

  // Certificates state for this vendor
  const [s3Certs, setS3Certs] = useState([]);
  const [genCerts, setGenCerts] = useState([]);
  const [certDialogOpen, setCertDialogOpen] = useState(false);

  // Manual transaction modal state
  const [txDialogOpen, setTxDialogOpen] = useState(false);
  const [editingTx, setEditingTx] = useState(null);
  const [txForm, setTxForm] = useState(EMPTY_TX_FORM);
  const [txSaving, setTxSaving] = useState(false);
  const [txError, setTxError] = useState('');

  // Treasury Challans state for this vendor
  const [challans, setChallans] = useState([]);
  const [challansLoading, setChallansLoading] = useState(true);
  const [challanDialogOpen, setChallanDialogOpen] = useState(false);
  const [challanForm, setChallanForm] = useState(EMPTY_CHALLAN_FORM);
  const [challanSaving, setChallanSaving] = useState(false);
  const [challanError, setChallanError] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchVendor = useCallback(async () => {
    try {
      const res = await apiClient.get(`/vendors/${id}/`);
      setVendor(res.data);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load vendor profile.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  const fetchTransactions = useCallback(async () => {
    setTxLoading(true);
    try {
      const res = await apiClient.get(`/vendors/${id}/transactions/`, {
        params: {
          page: txPage + 1,
          year: yearFilter || undefined,
          month: monthFilter || undefined,
          search: searchFilter.trim() || undefined,
        },
      });
      setTransactions(res.data.results || []);
      setTxCount(res.data.count || 0);
      setTxSummary(res.data.summary || null);
    } catch (err) {
      notify(extractApiError(err, 'Failed to load vendor transactions.'), 'error');
    } finally {
      setTxLoading(false);
    }
  }, [id, txPage, yearFilter, monthFilter, searchFilter, notify]);

  const fetchVendorCertificates = useCallback(async () => {
    try {
      const [s3Res, genRes] = await Promise.all([
        apiClient.get('/s3-tds/certificates/', { params: { vendor: id, page_size: 50 } }).catch(() => ({ data: { results: [] } })),
        apiClient.get('/certificates/', { params: { vendor: id, page_size: 50 } }).catch(() => ({ data: { results: [] } })),
      ]);
      setS3Certs(s3Res.data.results || []);
      setGenCerts(genRes.data.results || []);
    } catch {
      // Ignore if user lacks permission for one type
    }
  }, [id]);

  const fetchChallans = useCallback(async () => {
    setChallansLoading(true);
    try {
      const res = await apiClient.get('/s3-tds/challans/', {
        params: { vendor: id, page_size: 100 },
      });
      setChallans(res.data.results || res.data || []);
    } catch {
      setChallans([]);
    } finally {
      setChallansLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchVendor();
    fetchVendorCertificates();
    fetchChallans();
  }, [fetchVendor, fetchVendorCertificates, fetchChallans]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const downloadPdf = async (url, filename) => {
    try {
      const res = await apiClient.get(url, { responseType: 'blob' });
      const blobUrl = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      notify(extractApiError(err, 'Failed to download PDF.'), 'error');
    }
  };

  const openEditTxDialog = (tx) => {
    setEditingTx(tx);
    setTxForm({
      items: tx.items || '',
      payment_date: tx.payment_date || '',
      total_bill_amount: tx.total_bill_amount ?? '',
      vat_percentage: tx.vat_percentage ?? '',
      vat_amount: tx.vat_amount ?? '',
      tax_percentage: tx.tax_percentage ?? '',
      tax_amount: tx.tax_amount ?? '',
      net_amount: tx.net_amount ?? '',
      net_payment_by_bank: tx.net_payment_by_bank ?? '',
      budget_code: tx.budget_code || '',
      remarks: tx.remarks || '',
    });
    setTxError('');
    setTxDialogOpen(true);
  };

  const handleSaveTransaction = async (e) => {
    e.preventDefault();
    setTxSaving(true);
    setTxError('');
    try {
      const payload = {
        items: txForm.items,
        payment_date: txForm.payment_date || null,
        total_bill_amount: txForm.total_bill_amount || '0',
        vat_percentage: txForm.vat_percentage === '' ? null : txForm.vat_percentage,
        vat_amount: txForm.vat_amount || '0',
        tax_percentage: txForm.tax_percentage === '' ? null : txForm.tax_percentage,
        tax_amount: txForm.tax_amount || '0',
        net_amount: txForm.net_amount || txForm.total_bill_amount || '0',
        net_payment_by_bank: txForm.net_payment_by_bank || txForm.total_bill_amount || '0',
        budget_code: txForm.budget_code,
        remarks: txForm.remarks,
      };
      if (editingTx) {
        await apiClient.patch(`/vendors/${id}/transactions/${editingTx.id}/`, payload);
        notify('Transaction updated successfully.', 'success');
      } else {
        await apiClient.post(`/vendors/${id}/transactions/`, payload);
        notify('Transaction added successfully.', 'success');
      }
      setTxDialogOpen(false);
      setEditingTx(null);
      setTxForm(EMPTY_TX_FORM);
      fetchTransactions();
      fetchVendor();
    } catch (err) {
      setTxError(extractApiError(err, editingTx ? 'Failed to update transaction.' : 'Failed to add transaction.'));
    } finally {
      setTxSaving(false);
    }
  };

  const handleCreateChallan = async (e) => {
    e.preventDefault();
    setChallanSaving(true);
    setChallanError('');
    try {
      await apiClient.post('/s3-tds/challans/', {
        ...challanForm,
        vendor: Number(id),
      });
      notify('Treasury challan added successfully.', 'success');
      setChallanDialogOpen(false);
      setChallanForm(EMPTY_CHALLAN_FORM);
      fetchChallans();
    } catch (err) {
      setChallanError(extractApiError(err, 'Failed to add treasury challan.'));
    } finally {
      setChallanSaving(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ p: 4, textAlign: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box>
      <PageHeader
        title={vendor ? `${vendor.vendor_name}` : 'Vendor Details'}
        subtitle={
          vendor
            ? `${vendor.vendor_code} • BIN: ${vendor.bin_id || '-'} • TIN: ${vendor.tax_id || '-'}`
            : ''
        }
        actions={
          <>
            <Button variant="outlined" startIcon={<ArrowBackOutlined />} onClick={() => navigate('/vendors')}>
              All Vendors
            </Button>
            {(hasPermission('S3_TDS.add_s3tdscertificate') || hasPermission('certificates.add_issuedcertificate')) && (
              <Button
                variant="contained"
                startIcon={<VerifiedOutlined />}
                onClick={() => setCertDialogOpen(true)}
              >
                Certificates
              </Button>
            )}
          </>
        }
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {vendor && (
        <Card sx={{ mb: 3 }}>
          <CardContent sx={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
            <Box>
              <Typography variant="caption" color="text.secondary">Status</Typography>
              <Box sx={{ mt: 0.5 }}><StatusChip status={vendor.status} /></Box>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">BIN</Typography>
              <Typography variant="body2" fontWeight={600}>{vendor.bin_id || '-'}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">TIN</Typography>
              <Typography variant="body2" fontWeight={600}>{vendor.tax_id || '-'}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">Mobile / Email</Typography>
              <Typography variant="body2">{vendor.phone || '-'} • {vendor.email || '-'}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">Address</Typography>
              <Typography variant="body2">{vendor.address || '-'}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">Bank & Branch</Typography>
              <Typography variant="body2">
                {vendor.bank_name || '-'}{vendor.branch_name ? ` (${vendor.branch_name})` : ''}
              </Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">Account Name / No. / Routing</Typography>
              <Typography variant="body2">
                {vendor.account_name || '-'} • {vendor.account_number || '-'} • Routing: {vendor.routing_number || '-'}
              </Typography>
            </Box>
          </CardContent>
        </Card>
      )}

      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2.5 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab label={`Transactions (${txCount})`} />
          <Tab label={`Certificates (${s3Certs.length + genCerts.length})`} />
          <Tab label={`Treasury Challans (${challans.length})`} />
        </Tabs>
      </Box>

      {tab === 0 && (
        <>
          <Card sx={{ mb: 2.5 }}>
            <CardContent sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center' }}>
              <TextField
                select
                label="Month"
                size="small"
                value={monthFilter}
                onChange={(e) => {
                  setTxPage(0);
                  setMonthFilter(e.target.value);
                }}
                sx={{ minWidth: 160 }}
              >
                <MenuItem value="">All Months</MenuItem>
                {MONTH_NAMES.map((m, idx) => (
                  <MenuItem key={m} value={String(idx + 1)}>
                    {m}
                  </MenuItem>
                ))}
              </TextField>

              <TextField
                label="Year"
                type="number"
                size="small"
                value={yearFilter}
                onChange={(e) => {
                  setTxPage(0);
                  setYearFilter(e.target.value);
                }}
                sx={{ width: 120 }}
              />

              <TextField
                label="Search item, budget code, remarks"
                size="small"
                value={searchFilter}
                onChange={(e) => {
                  setTxPage(0);
                  setSearchFilter(e.target.value);
                }}
                sx={{ minWidth: 260 }}
              />
              {hasPermission('vendors.add_vendor') && (
                <Button
                  variant="contained"
                  startIcon={<AddOutlined />}
                  sx={{ ml: 'auto' }}
                  onClick={() => {
                    setEditingTx(null);
                    setTxForm(EMPTY_TX_FORM);
                    setTxError('');
                    setTxDialogOpen(true);
                  }}
                >
                  Add Transaction
                </Button>
              )}
            </CardContent>
          </Card>

          {txSummary && (
            <Grid container spacing={2} sx={{ mb: 2.5 }}>
              <Grid item xs={12} sm={6} md={2.4}>
                <Card><CardContent>
                  <Typography variant="caption" color="text.secondary">Transactions</Typography>
                  <Typography variant="h6">{txSummary.transaction_count}</Typography>
                </CardContent></Card>
              </Grid>
              <Grid item xs={12} sm={6} md={2.4}>
                <Card><CardContent>
                  <Typography variant="caption" color="text.secondary">Total Bill Amount</Typography>
                  <Typography variant="h6">{formatCurrency(txSummary.total_bill_amount)}</Typography>
                </CardContent></Card>
              </Grid>
              <Grid item xs={12} sm={6} md={2.4}>
                <Card><CardContent>
                  <Typography variant="caption" color="text.secondary">Total VAT</Typography>
                  <Typography variant="h6">{formatCurrency(txSummary.total_vat)}</Typography>
                </CardContent></Card>
              </Grid>
              <Grid item xs={12} sm={6} md={2.4}>
                <Card><CardContent>
                  <Typography variant="caption" color="text.secondary">Total TAX</Typography>
                  <Typography variant="h6">{formatCurrency(txSummary.total_tax)}</Typography>
                </CardContent></Card>
              </Grid>
              <Grid item xs={12} sm={6} md={2.4}>
                <Card><CardContent>
                  <Typography variant="caption" color="text.secondary">Net Payment by Bank</Typography>
                  <Typography variant="h6" color="primary.main">{formatCurrency(txSummary.total_net_payment_by_bank)}</Typography>
                </CardContent></Card>
              </Grid>
            </Grid>
          )}

          <Card>
            {txLoading ? (
              <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress /></Box>
            ) : transactions.length === 0 ? (
              <EmptyState
                title="No transactions match these filters"
                description="Try clearing the month/year filter or selecting a different period."
              />
            ) : (
              <>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Payment Date</TableCell>
                        <TableCell>Items / Details</TableCell>
                        <TableCell>Budget Code</TableCell>
                        <TableCell align="right">Total Bill</TableCell>
                        <TableCell align="right">VAT (%)</TableCell>
                        <TableCell align="right">VAT</TableCell>
                        <TableCell align="right">TAX (%)</TableCell>
                        <TableCell align="right">TAX</TableCell>
                        <TableCell align="right">Net Bank</TableCell>
                        {hasPermission('vendors.change_vendor') && <TableCell align="right">Actions</TableCell>}
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {transactions.map((tx) => (
                        <TableRow key={tx.id} hover>
                          <TableCell>{tx.payment_date || '-'}</TableCell>
                          <TableCell>{tx.items || '-'}</TableCell>
                          <TableCell>{tx.budget_code || '-'}</TableCell>
                          <TableCell align="right">{formatCurrency(tx.total_bill_amount)}</TableCell>
                          <TableCell align="right">{tx.vat_percentage ?? '-'}</TableCell>
                          <TableCell align="right">{formatCurrency(tx.vat_amount)}</TableCell>
                          <TableCell align="right">{tx.tax_percentage ?? '-'}</TableCell>
                          <TableCell align="right">{formatCurrency(tx.tax_amount)}</TableCell>
                          <TableCell align="right" sx={{ fontWeight: 600 }}>
                            {formatCurrency(tx.net_payment_by_bank)}
                          </TableCell>
                          {hasPermission('vendors.change_vendor') && (
                            <TableCell align="right">
                              <Tooltip title="Edit transaction">
                                <IconButton size="small" onClick={() => openEditTxDialog(tx)}>
                                  <EditOutlined fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
                <TablePagination
                  component="div"
                  count={txCount}
                  page={txPage}
                  onPageChange={(_, p) => setTxPage(p)}
                  rowsPerPage={25}
                  rowsPerPageOptions={[25]}
                />
              </>
            )}
          </Card>
        </>
      )}

      {tab === 1 && (
        <Card>
          <CardContent>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Typography variant="h6">Issued Certificates for {vendor?.vendor_name}</Typography>
              <Button variant="contained" startIcon={<VerifiedOutlined />} onClick={() => setCertDialogOpen(true)}>
                Generate New Certificate
              </Button>
            </Box>
            {s3Certs.length === 0 && genCerts.length === 0 ? (
              <EmptyState
                title="No certificates issued yet"
                description="Click Generate New Certificate to choose a certificate type and period."
              />
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Certificate / Serial #</TableCell>
                      <TableCell>Type</TableCell>
                      <TableCell>Period</TableCell>
                      <TableCell align="right">Tax / Net Amount</TableCell>
                      <TableCell align="right">Download</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {s3Certs.map((c) => (
                      <TableRow key={`s3-${c.id}`} hover>
                        <TableCell sx={{ fontWeight: 600 }}>{c.serial_no}</TableCell>
                        <TableCell><Chip label="Schedule 3 TDS" size="small" color="primary" variant="outlined" /></TableCell>
                        <TableCell>{c.period_type_display} ({c.period_from} – {c.period_to})</TableCell>
                        <TableCell align="right">{formatCurrency(c.total_tax_deducted)}</TableCell>
                        <TableCell align="right">
                          <Button
                            size="small"
                            startIcon={<PictureAsPdfOutlined />}
                            onClick={() => downloadPdf(`/s3-tds/certificates/${c.id}/download/`, `${c.serial_no.replaceAll('/', '_')}.pdf`)}
                          >
                            PDF
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {genCerts.map((c) => (
                      <TableRow key={`gen-${c.id}`} hover>
                        <TableCell sx={{ fontWeight: 600 }}>{c.certificate_number}</TableCell>
                        <TableCell><Chip label="Financial Cert" size="small" variant="outlined" /></TableCell>
                        <TableCell>{c.period_type_display} ({c.period_label})</TableCell>
                        <TableCell align="right">{formatCurrency(c.total_net_payment_by_bank)}</TableCell>
                        <TableCell align="right">
                          <Button
                            size="small"
                            startIcon={<PictureAsPdfOutlined />}
                            onClick={() => downloadPdf(`/certificates/${c.id}/download/`, `${c.certificate_number}.pdf`)}
                          >
                            PDF
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </CardContent>
        </Card>
      )}

      {tab === 2 && (
        <Card>
          <CardContent>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
              <Typography variant="h6">Treasury Challans for {vendor?.vendor_name}</Typography>
              {hasPermission('vendors.add_vendor') && (
                <Button
                  variant="contained"
                  startIcon={<AddOutlined />}
                  onClick={() => {
                    setChallanForm(EMPTY_CHALLAN_FORM);
                    setChallanError('');
                    setChallanDialogOpen(true);
                  }}
                >
                  Add Challan
                </Button>
              )}
            </Box>
            {challansLoading ? (
              <Box sx={{ p: 4, textAlign: 'center' }}><CircularProgress /></Box>
            ) : challans.length === 0 ? (
              <EmptyState
                title="No treasury challans recorded"
                description="Click Add Challan to record a treasury challan for this vendor."
              />
            ) : (
              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Challan Number</TableCell>
                      <TableCell>Challan Date</TableCell>
                      <TableCell>Bank Name</TableCell>
                      <TableCell align="right">Challan Amount</TableCell>
                      <TableCell>Remarks</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {challans.map((ch) => (
                      <TableRow key={ch.id} hover>
                        <TableCell sx={{ fontWeight: 600 }}>{ch.challan_number}</TableCell>
                        <TableCell>{ch.challan_date || '-'}</TableCell>
                        <TableCell>{ch.bank_name || '-'}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 600 }}>
                          {formatCurrency(ch.challan_amount)}
                        </TableCell>
                        <TableCell>{ch.remarks || '-'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </CardContent>
        </Card>
      )}

      <CreateCertificateDialog
        open={certDialogOpen}
        onClose={() => setCertDialogOpen(false)}
        preselectedVendor={vendor}
        onCreated={() => {
          fetchVendorCertificates();
          setTab(1);
        }}
      />

      <Dialog
        open={txDialogOpen}
        onClose={() => !txSaving && setTxDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <form onSubmit={handleSaveTransaction}>
          <DialogTitle>{editingTx ? 'Edit Transaction' : 'Add Transaction'} for {vendor?.vendor_name}</DialogTitle>
          <DialogContent>
            {txError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {txError}
              </Alert>
            )}
            <Grid container spacing={2} sx={{ mt: 0.5 }}>
              <Grid item xs={12} sm={8}>
                <TextField
                  label="Items / Description"
                  fullWidth
                  required
                  value={txForm.items}
                  onChange={(e) => setTxForm({ ...txForm, items: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  label="Payment Date"
                  type="date"
                  fullWidth
                  required
                  InputLabelProps={{ shrink: true }}
                  value={txForm.payment_date}
                  onChange={(e) => setTxForm({ ...txForm, payment_date: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  label="Total Bill Amount"
                  type="number"
                  inputProps={{ step: '0.01' }}
                  fullWidth
                  required
                  value={txForm.total_bill_amount}
                  onChange={(e) => setTxForm({ ...txForm, total_bill_amount: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  label="VAT % Rate"
                  type="number"
                  inputProps={{ step: '0.01' }}
                  fullWidth
                  value={txForm.vat_percentage}
                  onChange={(e) => setTxForm({ ...txForm, vat_percentage: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  label="VAT Amount"
                  type="number"
                  inputProps={{ step: '0.01' }}
                  fullWidth
                  value={txForm.vat_amount}
                  onChange={(e) => setTxForm({ ...txForm, vat_amount: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  label="TAX % Rate"
                  type="number"
                  inputProps={{ step: '0.01' }}
                  fullWidth
                  value={txForm.tax_percentage}
                  onChange={(e) => setTxForm({ ...txForm, tax_percentage: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  label="TAX Amount"
                  type="number"
                  inputProps={{ step: '0.01' }}
                  fullWidth
                  value={txForm.tax_amount}
                  onChange={(e) => setTxForm({ ...txForm, tax_amount: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  label="Net Amount"
                  type="number"
                  inputProps={{ step: '0.01' }}
                  fullWidth
                  value={txForm.net_amount}
                  onChange={(e) => setTxForm({ ...txForm, net_amount: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  label="Net Payment by Bank"
                  type="number"
                  inputProps={{ step: '0.01' }}
                  fullWidth
                  value={txForm.net_payment_by_bank}
                  onChange={(e) => setTxForm({ ...txForm, net_payment_by_bank: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  label="Budget Code"
                  fullWidth
                  value={txForm.budget_code}
                  onChange={(e) => setTxForm({ ...txForm, budget_code: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField
                  label="Remarks"
                  fullWidth
                  value={txForm.remarks}
                  onChange={(e) => setTxForm({ ...txForm, remarks: e.target.value })}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setTxDialogOpen(false)} disabled={txSaving} color="inherit">
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={txSaving}>
              {txSaving ? 'Saving...' : editingTx ? 'Save Changes' : 'Save Transaction'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>

      <Dialog
        open={challanDialogOpen}
        onClose={() => !challanSaving && setChallanDialogOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <form onSubmit={handleCreateChallan}>
          <DialogTitle>Add Treasury Challan for {vendor?.vendor_name}</DialogTitle>
          <DialogContent>
            {challanError && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {challanError}
              </Alert>
            )}
            <Grid container spacing={2} sx={{ mt: 0.5 }}>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Challan Number"
                  fullWidth
                  required
                  value={challanForm.challan_number}
                  onChange={(e) => setChallanForm({ ...challanForm, challan_number: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Challan Date"
                  type="date"
                  fullWidth
                  required
                  InputLabelProps={{ shrink: true }}
                  value={challanForm.challan_date}
                  onChange={(e) => setChallanForm({ ...challanForm, challan_date: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Bank Name"
                  fullWidth
                  value={challanForm.bank_name}
                  onChange={(e) => setChallanForm({ ...challanForm, bank_name: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Challan Amount"
                  type="number"
                  inputProps={{ step: '0.01' }}
                  fullWidth
                  required
                  value={challanForm.challan_amount}
                  onChange={(e) => setChallanForm({ ...challanForm, challan_amount: e.target.value })}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  label="Remarks"
                  fullWidth
                  multiline
                  rows={2}
                  value={challanForm.remarks}
                  onChange={(e) => setChallanForm({ ...challanForm, remarks: e.target.value })}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setChallanDialogOpen(false)} disabled={challanSaving} color="inherit">
              Cancel
            </Button>
            <Button type="submit" variant="contained" disabled={challanSaving}>
              {challanSaving ? 'Saving...' : 'Save Challan'}
            </Button>
          </DialogActions>
        </form>
      </Dialog>
    </Box>
  );
}
