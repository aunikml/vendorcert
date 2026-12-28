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
  Chip,
  Alert,
  CircularProgress,
} from '@mui/material';
import { AddOutlined, PictureAsPdfOutlined } from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import CreateCertificateDialog from '../components/CreateCertificateDialog';
import { formatCurrency } from '../utils/format';

export default function CertificatesPage() {
  const [certificates, setCertificates] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [periodType, setPeriodType] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const fetchCertificates = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/certificates/', {
        params: {
          page: page + 1,
          search: search.trim() || undefined,
          period_type: periodType || undefined,
        },
      });
      setCertificates(res.data.results || []);
      setCount(res.data.count || 0);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load certificates.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, periodType]);

  useEffect(() => {
    fetchCertificates();
  }, [fetchCertificates]);

  useEffect(() => {
    apiClient
      .get('/vendors/', { params: { page_size: 200 } })
      .then((res) => setVendors(res.data.results || []))
      .catch(() => {});
  }, []);

  const handleDownloadPdf = async (cert) => {
    try {
      const res = await apiClient.get(`/certificates/${cert.id}/download/`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${cert.certificate_number}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      notify(extractApiError(err, 'Failed to download certificate PDF.'), 'error');
    }
  };

  return (
    <Box>
      <PageHeader
        title="Vendor Certificates"
        subtitle="Generate and download Monthly, Quarterly, and Half-Yearly vendor certificates"
        actions={
          hasPermission('certificates.add_issuedcertificate') && (
            <Button variant="contained" startIcon={<AddOutlined />} onClick={() => setCreateOpen(true)}>
              Create Certificate
            </Button>
          )
        }
      />

      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          <TextField
            label="Search certificate # or vendor"
            size="small"
            value={search}
            onChange={(e) => {
              setPage(0);
              setSearch(e.target.value);
            }}
            sx={{ minWidth: 260 }}
          />
          <TextField
            select
            label="Period Type"
            size="small"
            value={periodType}
            onChange={(e) => {
              setPage(0);
              setPeriodType(e.target.value);
            }}
            sx={{ minWidth: 180 }}
          >
            <MenuItem value="">All Periods</MenuItem>
            <MenuItem value="monthly">Monthly</MenuItem>
            <MenuItem value="quarterly">Quarterly</MenuItem>
            <MenuItem value="half_yearly">Half-Yearly</MenuItem>
          </TextField>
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
        ) : certificates.length === 0 ? (
          <EmptyState
            title="No certificates generated yet"
            description="Choose a vendor to generate a Monthly, Quarterly, or Half-Yearly certificate."
            actionLabel={hasPermission('certificates.add_issuedcertificate') ? 'Create Certificate' : undefined}
            onAction={() => setCreateOpen(true)}
          />
        ) : (
          <>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Certificate #</TableCell>
                    <TableCell>Vendor</TableCell>
                    <TableCell>BIN ID</TableCell>
                    <TableCell>Period Type</TableCell>
                    <TableCell>Period</TableCell>
                    <TableCell align="right">Total Bill</TableCell>
                    <TableCell align="right">Net Bank Payment</TableCell>
                    <TableCell>Issued Date</TableCell>
                    <TableCell align="right">PDF</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {certificates.map((c) => (
                    <TableRow key={c.id} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{c.certificate_number}</TableCell>
                      <TableCell>{c.vendor_name}</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>
                        {c.vendor_bin_id || '-'}
                      </TableCell>
                      <TableCell>
                        <Chip label={c.period_type_display} size="small" variant="outlined" />
                      </TableCell>
                      <TableCell>{c.period_label}</TableCell>
                      <TableCell align="right">{formatCurrency(c.total_bill_amount)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600 }}>
                        {formatCurrency(c.total_net_payment_by_bank)}
                      </TableCell>
                      <TableCell>{new Date(c.issued_at).toLocaleDateString()}</TableCell>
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

      <CreateCertificateDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        vendors={vendors}
        onCreated={fetchCertificates}
      />
    </Box>
  );
}
