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
} from '@mui/material';
import {
  ArrowBackOutlined,
  VerifiedOutlined,
  PictureAsPdfOutlined,
} from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';
import StatusChip from '../components/StatusChip';
import EmptyState from '../components/EmptyState';
import CreateCertificateDialog from '../components/CreateCertificateDialog';
import { MONTH_NAMES, formatCurrency } from '../utils/format';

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

  useEffect(() => {
    fetchVendor();
    fetchVendorCertificates();
  }, [fetchVendor, fetchVendorCertificates]);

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
              <Typography variant="caption" color="text.secondary">BIN ID</Typography>
              <Typography variant="body2" fontWeight={600}>{vendor.bin_id || '-'}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">Tax ID / TIN</Typography>
              <Typography variant="body2" fontWeight={600}>{vendor.tax_id || '-'}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">Email / Phone</Typography>
              <Typography variant="body2">{vendor.email || '-'} • {vendor.phone || '-'}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">Address</Typography>
              <Typography variant="body2">{vendor.address || '-'}</Typography>
            </Box>
          </CardContent>
        </Card>
      )}

      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2.5 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab label={`Transactions (${txCount})`} />
          <Tab label={`Certificates (${s3Certs.length + genCerts.length})`} />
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

      <CreateCertificateDialog
        open={certDialogOpen}
        onClose={() => setCertDialogOpen(false)}
        preselectedVendor={vendor}
        onCreated={() => {
          fetchVendorCertificates();
          setTab(1);
        }}
      />
    </Box>
  );
}
