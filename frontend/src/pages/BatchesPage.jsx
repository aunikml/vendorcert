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
  MenuItem,
  Button,
  IconButton,
  Tooltip,
  Alert,
  CircularProgress,
} from '@mui/material';
import {
  CloudUploadOutlined,
  AssessmentOutlined,
  ReportProblemOutlined,
  AddOutlined,
} from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/PageHeader';
import StatusChip from '../components/StatusChip';
import EmptyState from '../components/EmptyState';
import { getMonthName } from '../utils/format';

const BATCH_STATUSES = [
  'Draft',
  'Uploaded',
  'Validating',
  'Validation Failed',
  'Ready for Review',
  'Approved',
  'Processing',
  'Completed',
  'Rejected',
];

export default function BatchesPage() {
  const [batches, setBatches] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const { hasPermission } = useAuth();
  const navigate = useNavigate();

  const fetchBatches = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page: page + 1 };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      const res = await apiClient.get('/batches/', { params });
      setBatches(res.data.results || []);
      setCount(res.data.count || 0);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load monthly batches.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    fetchBatches();
  }, [fetchBatches]);

  return (
    <Box>
      <PageHeader
        title="Monthly Batches"
        subtitle="Manage monthly CSV processing batches, validation reports, and approvals"
        actions={
          hasPermission('imports.add_certificatebatch') && (
            <Button variant="contained" startIcon={<AddOutlined />} onClick={() => navigate('/batches/new')}>
              Create New Batch
            </Button>
          )
        }
      />

      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          <TextField
            label="Search batches"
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
            label="Status"
            size="small"
            value={statusFilter}
            onChange={(e) => {
              setPage(0);
              setStatusFilter(e.target.value);
            }}
            sx={{ minWidth: 200 }}
          >
            <MenuItem value="">All Statuses</MenuItem>
            {BATCH_STATUSES.map((st) => (
              <MenuItem key={st} value={st}>
                {st}
              </MenuItem>
            ))}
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
        ) : batches.length === 0 ? (
          <EmptyState
            title="No monthly batches found"
            description="Create a new monthly batch to upload and process vendor transactions."
            actionLabel={hasPermission('imports.add_certificatebatch') ? 'Create New Batch' : undefined}
            onAction={() => navigate('/batches/new')}
          />
        ) : (
          <>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Batch Reference</TableCell>
                    <TableCell>Reporting Period</TableCell>
                    <TableCell>Financial Year</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell align="right">Transactions</TableCell>
                    <TableCell align="right">Vendors</TableCell>
                    <TableCell>Uploaded By</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {batches.map((b) => (
                    <TableRow key={b.id} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{b.batch_reference}</TableCell>
                      <TableCell>
                        {getMonthName(b.reporting_month)} {b.reporting_year}
                      </TableCell>
                      <TableCell>{b.financial_year}</TableCell>
                      <TableCell>
                        <StatusChip status={b.status} />
                      </TableCell>
                      <TableCell align="right">{b.total_transactions}</TableCell>
                      <TableCell align="right">{b.total_vendors}</TableCell>
                      <TableCell>{b.uploaded_by_name || '-'}</TableCell>
                      <TableCell align="right">
                        {hasPermission('imports.upload_certificatebatch') && (
                          <Tooltip title="Upload CSV">
                            <IconButton size="small" onClick={() => navigate(`/batches/${b.id}/upload`)}>
                              <CloudUploadOutlined fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        )}
                        <Tooltip title="Validation Report">
                          <IconButton size="small" onClick={() => navigate(`/batches/${b.id}/validation`)}>
                            <ReportProblemOutlined fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Vendor Aggregation Preview">
                          <IconButton size="small" onClick={() => navigate(`/batches/${b.id}/aggregations`)}>
                            <AssessmentOutlined fontSize="small" />
                          </IconButton>
                        </Tooltip>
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
    </Box>
  );
}
