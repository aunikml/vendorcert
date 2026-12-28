import React, { useEffect, useState, useCallback } from 'react';
import { useParams } from 'react-router-dom';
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
  TableSortLabel,
  TextField,
  Button,
  Alert,
  CircularProgress,
  Drawer,
  IconButton,
  Divider,
} from '@mui/material';
import { CloseOutlined, CheckCircleOutline, CancelOutlined } from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';
import StatusChip from '../components/StatusChip';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import { formatCurrency, getMonthName } from '../utils/format';

export default function AggregationPreviewPage() {
  const { id } = useParams();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const [batch, setBatch] = useState(null);
  const [aggregations, setAggregations] = useState([]);
  const [reconciliation, setReconciliation] = useState(null);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [ordering, setOrdering] = useState('vendor__vendor_name');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Vendor drill-down drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [vendorDetail, setVendorDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Approve / Reject dialogs
  const [approveOpen, setApproveOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [batchRes, aggRes] = await Promise.all([
        apiClient.get(`/batches/${id}/`),
        apiClient.get(`/batches/${id}/aggregations/`, {
          params: {
            page: page + 1,
            search: search.trim() || undefined,
            ordering,
          },
        }),
      ]);
      setBatch(batchRes.data);
      setAggregations(aggRes.data.results || []);
      setCount(aggRes.data.count || 0);
      setReconciliation(aggRes.data.reconciliation || null);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load vendor aggregations.'));
    } finally {
      setLoading(false);
    }
  }, [id, page, search, ordering]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSort = (field) => {
    setPage(0);
    setOrdering((prev) => (prev === field ? `-${field}` : field));
  };

  const openVendorDetail = async (vendorId) => {
    setDrawerOpen(true);
    setDetailLoading(true);
    setVendorDetail(null);
    try {
      const res = await apiClient.get(`/batches/${id}/aggregations/${vendorId}/`);
      setVendorDetail(res.data);
    } catch (err) {
      notify(extractApiError(err, 'Failed to load vendor transactions.'), 'error');
      setDrawerOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleApprove = async () => {
    setActionLoading(true);
    try {
      const res = await apiClient.post(`/batches/${id}/approve/`);
      setBatch(res.data);
      setApproveOpen(false);
      notify('Batch approved successfully.', 'success');
    } catch (err) {
      notify(extractApiError(err, 'Failed to approve batch.'), 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async () => {
    if (!rejectionReason.trim()) {
      notify('Please provide a rejection reason.', 'warning');
      return;
    }
    setActionLoading(true);
    try {
      const res = await apiClient.post(`/batches/${id}/reject/`, { reason: rejectionReason.trim() });
      setBatch(res.data);
      setRejectOpen(false);
      setRejectionReason('');
      notify('Batch rejected.', 'info');
    } catch (err) {
      notify(extractApiError(err, 'Failed to reject batch.'), 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const canReview = batch?.status === 'Ready for Review';

  return (
    <Box>
      <PageHeader
        title={`Vendor Aggregation${batch ? ` — ${batch.batch_reference}` : ''}`}
        subtitle={
          batch
            ? `${getMonthName(batch.reporting_month)} ${batch.reporting_year} • Financial Year ${batch.financial_year}`
            : 'Batch-level financial reconciliation and vendor totals'
        }
        actions={
          <>
            {batch && <StatusChip status={batch.status} size="medium" />}
            {canReview && hasPermission('imports.approve_certificatebatch') && (
              <Button
                variant="contained"
                color="success"
                startIcon={<CheckCircleOutline />}
                onClick={() => setApproveOpen(true)}
              >
                Approve Batch
              </Button>
            )}
            {canReview && hasPermission('imports.reject_certificatebatch') && (
              <Button
                variant="outlined"
                color="error"
                startIcon={<CancelOutlined />}
                onClick={() => setRejectOpen(true)}
              >
                Reject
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

      {reconciliation && (
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid item xs={12} sm={6} md={2.4}>
            <Card>
              <CardContent>
                <Typography variant="caption" color="text.secondary">
                  Total Vendors / Txns
                </Typography>
                <Typography variant="h6" sx={{ mt: 0.5 }}>
                  {reconciliation.total_vendors} / {reconciliation.total_transactions}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} sm={6} md={2.4}>
            <Card>
              <CardContent>
                <Typography variant="caption" color="text.secondary">
                  Total Bill Amount
                </Typography>
                <Typography variant="h6" sx={{ mt: 0.5 }}>
                  {formatCurrency(reconciliation.total_bill_amount)}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} sm={6} md={2.4}>
            <Card>
              <CardContent>
                <Typography variant="caption" color="text.secondary">
                  Total VAT
                </Typography>
                <Typography variant="h6" sx={{ mt: 0.5 }}>
                  {formatCurrency(reconciliation.total_vat)}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} sm={6} md={2.4}>
            <Card>
              <CardContent>
                <Typography variant="caption" color="text.secondary">
                  Total TAX
                </Typography>
                <Typography variant="h6" sx={{ mt: 0.5 }}>
                  {formatCurrency(reconciliation.total_tax)}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} sm={6} md={2.4}>
            <Card>
              <CardContent>
                <Typography variant="caption" color="text.secondary">
                  Net Payment by Bank
                </Typography>
                <Typography variant="h6" color="primary.main" sx={{ mt: 0.5 }}>
                  {formatCurrency(reconciliation.total_net_payment_by_bank)}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}

      <Card sx={{ mb: 2.5 }}>
        <CardContent>
          <TextField
            label="Search vendor name or code"
            size="small"
            value={search}
            onChange={(e) => {
              setPage(0);
              setSearch(e.target.value);
            }}
            sx={{ minWidth: 300 }}
          />
        </CardContent>
      </Card>

      <Card>
        {loading ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <CircularProgress />
          </Box>
        ) : aggregations.length === 0 ? (
          <EmptyState
            title="No vendor aggregations yet"
            description="Upload and process a valid CSV file for this batch to generate vendor aggregations."
          />
        ) : (
          <>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>
                      <TableSortLabel
                        active={ordering.includes('vendor__vendor_name')}
                        direction={ordering === '-vendor__vendor_name' ? 'desc' : 'asc'}
                        onClick={() => handleSort('vendor__vendor_name')}
                      >
                        Vendor Name
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">
                      <TableSortLabel
                        active={ordering.includes('transaction_count')}
                        direction={ordering === '-transaction_count' ? 'desc' : 'asc'}
                        onClick={() => handleSort('transaction_count')}
                      >
                        Txns
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">
                      <TableSortLabel
                        active={ordering.includes('total_bill_amount')}
                        direction={ordering === '-total_bill_amount' ? 'desc' : 'asc'}
                        onClick={() => handleSort('total_bill_amount')}
                      >
                        Total Bill
                      </TableSortLabel>
                    </TableCell>
                    <TableCell align="right">VAT</TableCell>
                    <TableCell align="right">TAX</TableCell>
                    <TableCell align="right">Net Amount</TableCell>
                    <TableCell align="right">
                      <TableSortLabel
                        active={ordering.includes('total_net_payment_by_bank')}
                        direction={ordering === '-total_net_payment_by_bank' ? 'desc' : 'asc'}
                        onClick={() => handleSort('total_net_payment_by_bank')}
                      >
                        Net Payment by Bank
                      </TableSortLabel>
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {aggregations.map((row) => (
                    <TableRow
                      key={row.id}
                      hover
                      sx={{ cursor: 'pointer' }}
                      onClick={() => openVendorDetail(row.vendor)}
                    >
                      <TableCell>
                        <Typography variant="body2" fontWeight={600} color="primary.main">
                          {row.vendor_name}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {row.vendor_code}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">{row.transaction_count}</TableCell>
                      <TableCell align="right">{formatCurrency(row.total_bill_amount)}</TableCell>
                      <TableCell align="right">{formatCurrency(row.total_vat)}</TableCell>
                      <TableCell align="right">{formatCurrency(row.total_tax)}</TableCell>
                      <TableCell align="right">{formatCurrency(row.total_net_amount)}</TableCell>
                      <TableCell align="right" sx={{ fontWeight: 600 }}>
                        {formatCurrency(row.total_net_payment_by_bank)}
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

      <Drawer
        anchor="right"
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        PaperProps={{ sx: { width: { xs: '100%', md: 780 }, p: 3 } }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Typography variant="h6">
            {vendorDetail?.aggregation?.vendor_name || 'Vendor Transactions'}
          </Typography>
          <IconButton onClick={() => setDrawerOpen(false)}>
            <CloseOutlined />
          </IconButton>
        </Box>
        <Divider sx={{ mb: 2 }} />
        {detailLoading ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <CircularProgress />
          </Box>
        ) : vendorDetail ? (
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Row</TableCell>
                  <TableCell>Items</TableCell>
                  <TableCell>Payment Date</TableCell>
                  <TableCell align="right">Bill Amount</TableCell>
                  <TableCell align="right">VAT (%)</TableCell>
                  <TableCell align="right">VAT</TableCell>
                  <TableCell align="right">TAX (%)</TableCell>
                  <TableCell align="right">TAX</TableCell>
                  <TableCell align="right">Net Bank</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {vendorDetail.transactions.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell>{tx.source_row_number}</TableCell>
                    <TableCell>{tx.items || '-'}</TableCell>
                    <TableCell>{tx.payment_date || '-'}</TableCell>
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
        ) : null}
      </Drawer>

      <ConfirmDialog
        open={approveOpen}
        title="Approve Monthly Batch"
        message={`Are you sure you want to approve batch ${batch?.batch_reference}? Once approved, this aggregation is locked for future certificate generation.`}
        confirmLabel="Approve Batch"
        confirmColor="success"
        loading={actionLoading}
        onConfirm={handleApprove}
        onClose={() => setApproveOpen(false)}
      />

      <ConfirmDialog
        open={rejectOpen}
        title="Reject Monthly Batch"
        message={`Provide a reason for rejecting batch ${batch?.batch_reference}.`}
        confirmLabel="Reject Batch"
        confirmColor="error"
        loading={actionLoading}
        onConfirm={handleReject}
        onClose={() => setRejectOpen(false)}
      >
        <TextField
          label="Rejection Reason"
          fullWidth
          multiline
          rows={3}
          required
          value={rejectionReason}
          onChange={(e) => setRejectionReason(e.target.value)}
        />
      </ConfirmDialog>
    </Box>
  );
}
