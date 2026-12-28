import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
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
  Button,
  Alert,
  CircularProgress,
  Typography,
  Chip,
} from '@mui/material';
import { DownloadOutlined, CloudUploadOutlined, CheckCircleOutline } from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import PageHeader from '../components/PageHeader';
import StatusChip from '../components/StatusChip';
import EmptyState from '../components/EmptyState';

export default function ValidationReportPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [batch, setBatch] = useState(null);
  const [errors, setErrors] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState('');

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setApiError('');
    try {
      const [batchRes, errRes] = await Promise.all([
        apiClient.get(`/batches/${id}/`),
        apiClient.get(`/batches/${id}/validation-errors/`, { params: { page: page + 1 } }),
      ]);
      setBatch(batchRes.data);
      setErrors(errRes.data.results || []);
      setCount(errRes.data.count || 0);
    } catch (err) {
      setApiError(extractApiError(err, 'Failed to load validation report.'));
    } finally {
      setLoading(false);
    }
  }, [id, page]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleDownload = async () => {
    try {
      const res = await apiClient.get(`/batches/${id}/validation-errors/export/`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${batch?.batch_reference || 'batch'}_validation_errors.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setApiError(extractApiError(err, 'Failed to export error report.'));
    }
  };

  return (
    <Box>
      <PageHeader
        title={`Validation Report${batch ? ` — ${batch.batch_reference}` : ''}`}
        subtitle="Review row-level CSV validation errors before processing"
        actions={
          <>
            {count > 0 && (
              <Button variant="outlined" startIcon={<DownloadOutlined />} onClick={handleDownload}>
                Export Errors (CSV)
              </Button>
            )}
            <Button
              variant="contained"
              startIcon={<CloudUploadOutlined />}
              onClick={() => navigate(`/batches/${id}/upload`)}
            >
              Re-upload CSV
            </Button>
          </>
        }
      />

      {apiError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {apiError}
        </Alert>
      )}

      {batch && (
        <Card sx={{ mb: 3 }}>
          <CardContent sx={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Status
              </Typography>
              <Box sx={{ mt: 0.5 }}>
                <StatusChip status={batch.status} />
              </Box>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Total Rows
              </Typography>
              <Typography variant="h6">{batch.total_transactions}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Unique Vendors
              </Typography>
              <Typography variant="h6">{batch.total_vendors}</Typography>
            </Box>
            <Box>
              <Typography variant="caption" color="text.secondary">
                Invalid Rows
              </Typography>
              <Typography variant="h6" color={batch.invalid_row_count > 0 ? 'error.main' : 'success.main'}>
                {batch.invalid_row_count}
              </Typography>
            </Box>
          </CardContent>
        </Card>
      )}

      <Card>
        {loading ? (
          <Box sx={{ p: 4, textAlign: 'center' }}>
            <CircularProgress />
          </Box>
        ) : errors.length === 0 ? (
          <EmptyState
            icon={CheckCircleOutline}
            title="No validation errors"
            description="All CSV rows passed validation checks and are ready for aggregation."
            actionLabel="Go to Upload & Process"
            onAction={() => navigate(`/batches/${id}/upload`)}
          />
        ) : (
          <>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Row #</TableCell>
                    <TableCell>Column</TableCell>
                    <TableCell>Error Code</TableCell>
                    <TableCell>Message</TableCell>
                    <TableCell>Raw Value</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {errors.map((err) => (
                    <TableRow key={err.id} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{err.row_number}</TableCell>
                      <TableCell>{err.column_name}</TableCell>
                      <TableCell>
                        <Chip label={err.error_code} size="small" color="error" variant="outlined" />
                      </TableCell>
                      <TableCell>{err.error_message}</TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>
                        {err.raw_value || '(blank)'}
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
