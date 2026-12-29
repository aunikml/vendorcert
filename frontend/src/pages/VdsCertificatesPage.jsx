import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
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
  Button,
  Alert,
  CircularProgress,
  Chip,
} from '@mui/material';
import { AddOutlined, PictureAsPdfOutlined, SettingsOutlined } from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';
import EmptyState from '../components/EmptyState';
import CreateCertificateDialog from '../components/CreateCertificateDialog';
import { formatCurrency } from '../utils/format';

export default function VdsCertificatesPage() {
  const [certs, setCerts] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/vds-certificates/', {
        params: { page: page + 1, search: search.trim() || undefined },
      });
      setCerts(res.data.results || []);
      setCount(res.data.count || 0);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load VDS certificates.'));
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  useEffect(() => {
    apiClient
      .get('/vendors/', { params: { page_size: 200 } })
      .then((res) => setVendors(res.data.results || []))
      .catch(() => {});
  }, []);

  const handleDownloadPdf = async (cert) => {
    try {
      const res = await apiClient.get(`/vds-certificates/${cert.id}/download/`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${cert.certificate_no.replaceAll('/', '_')}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      notify(extractApiError(err, 'Failed to download VDS PDF.'), 'error');
    }
  };

  return (
    <Box>
      <PageHeader
        title="VDS Certificates (Mushak 6.6)"
        subtitle="Generate and download VAT Deduction at Source (Mushak 6.6) certificates"
        actions={
          <>
            {hasPermission('vds_certificate.view_vdstemplate') && (
              <Button variant="outlined" startIcon={<SettingsOutlined />} onClick={() => navigate('/vds-certificates/template')}>
                Edit VDS Template & Logo
              </Button>
            )}
            {hasPermission('vds_certificate.add_vdscertificate') && (
              <Button variant="contained" startIcon={<AddOutlined />} onClick={() => setCreateOpen(true)}>
                Generate VDS Certificate
              </Button>
            )}
          </>
        }
      />

      <Card sx={{ mb: 3 }}>
        <CardContent>
          <TextField
            label="Search certificate no., vendor, or BIN ID"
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
            title="No VDS certificates yet"
            description="Choose a vendor and period to generate a Mushak 6.6 VDS certificate."
            actionLabel={hasPermission('vds_certificate.add_vdscertificate') ? 'Generate VDS Certificate' : undefined}
            onAction={() => setCreateOpen(true)}
          />
        ) : (
          <>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Certificate No.</TableCell>
                    <TableCell>Supplier (Vendor)</TableCell>
                    <TableCell>BIN ID</TableCell>
                    <TableCell>Period</TableCell>
                    <TableCell>Challan</TableCell>
                    <TableCell align="right">Total Supply</TableCell>
                    <TableCell align="right">VDS Deducted</TableCell>
                    <TableCell align="right">PDF</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {certs.map((c) => (
                    <TableRow key={c.id} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{c.certificate_no}</TableCell>
                      <TableCell>{c.vendor_name}</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>
                        {c.vendor_bin_id || '-'}
                      </TableCell>
                      <TableCell>
                        <Chip label={c.period_type_display} size="small" variant="outlined" sx={{ mr: 1 }} />
                        {c.period_from} to {c.period_to}
                      </TableCell>
                      <TableCell>{c.challan_number || '-'}</TableCell>
                      <TableCell align="right">{formatCurrency(c.total_supply_amount)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600 }}>
                        {formatCurrency(c.total_vds_deducted)}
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

      <CreateCertificateDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        vendors={vendors}
        onCreated={fetchList}
      />
    </Box>
  );
}
