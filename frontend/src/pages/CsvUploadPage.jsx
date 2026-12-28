import React, { useEffect, useState, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  LinearProgress,
  Alert,
  Grid,
  TextField,
  MenuItem,
  Divider,
  Chip,
} from '@mui/material';
import {
  CloudUploadOutlined,
  InsertDriveFileOutlined,
  CheckCircleOutline,
  ErrorOutline,
  DownloadOutlined,
} from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';
import StatusChip from '../components/StatusChip';
import { formatBytes, getMonthName } from '../utils/format';

export default function CsvUploadPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { notify } = useNotification();
  const fileInputRef = useRef(null);

  const [batches, setBatches] = useState([]);
  const [selectedBatchId, setSelectedBatchId] = useState(id || '');
  const [batch, setBatch] = useState(null);
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [validationResult, setValidationResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .get('/batches/')
      .then((res) => setBatches(res.data.results || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedBatchId) {
      setBatch(null);
      return;
    }
    apiClient
      .get(`/batches/${selectedBatchId}/`)
      .then((res) => {
        setBatch(res.data);
        if (res.data.validation_summary && Object.keys(res.data.validation_summary).length > 0) {
          setValidationResult(res.data.validation_summary);
        }
      })
      .catch((err) => setError(extractApiError(err, 'Failed to load batch details.')));
  }, [selectedBatchId]);

  const handleFileSelect = (chosen) => {
    if (!chosen) return;
    if (!chosen.name.toLowerCase().endsWith('.csv')) {
      setError('Please select a valid .csv file.');
      return;
    }
    setError('');
    setFile(chosen);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files?.[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleUpload = async () => {
    if (!selectedBatchId || !file) return;
    setError('');
    setUploading(true);
    setUploadProgress(0);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await apiClient.post(`/batches/${selectedBatchId}/upload/`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) {
            setUploadProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      });
      setBatch(res.data.batch);
      setValidationResult(res.data.validation);
      if (res.data.validation?.is_valid) {
        notify('CSV uploaded and validated successfully.', 'success');
      } else {
        notify('CSV uploaded, but validation errors were detected.', 'warning');
      }
    } catch (err) {
      setError(extractApiError(err, 'CSV upload failed.'));
    } finally {
      setUploading(false);
    }
  };

  const handleProcess = async () => {
    if (!selectedBatchId) return;
    setError('');
    setProcessing(true);
    try {
      const res = await apiClient.post(`/batches/${selectedBatchId}/process/`);
      setBatch(res.data.batch);
      notify('Transactions grouped and aggregated by vendor.', 'success');
      navigate(`/batches/${selectedBatchId}/aggregations`);
    } catch (err) {
      setError(extractApiError(err, 'Failed to process batch.'));
    } finally {
      setProcessing(false);
    }
  };

  const handleDownloadErrors = async () => {
    try {
      const res = await apiClient.get(`/batches/${selectedBatchId}/validation-errors/export/`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${batch?.batch_reference || 'batch'}_validation_errors.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setError(extractApiError(err, 'Failed to download error report.'));
    }
  };

  return (
    <Box>
      <PageHeader
        title="CSV Upload & Validation"
        subtitle="Upload the 16-column monthly financial transaction CSV file"
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Grid container spacing={3}>
        <Grid item xs={12} md={7}>
          <Card>
            <CardContent>
              <TextField
                select
                label="Target Monthly Batch"
                fullWidth
                value={selectedBatchId}
                onChange={(e) => setSelectedBatchId(e.target.value)}
                sx={{ mb: 3 }}
              >
                {batches.map((b) => (
                  <MenuItem key={b.id} value={b.id}>
                    {b.batch_reference} — {getMonthName(b.reporting_month)} {b.reporting_year} ({b.status})
                  </MenuItem>
                ))}
              </TextField>

              <Box
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                sx={{
                  border: '2px dashed',
                  borderColor: dragActive ? 'secondary.main' : '#CBD5E1',
                  backgroundColor: dragActive ? '#F0F9FF' : '#F8FAFC',
                  borderRadius: 2,
                  p: 5,
                  textAlign: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  hidden
                  onChange={(e) => handleFileSelect(e.target.files?.[0])}
                />
                <CloudUploadOutlined sx={{ fontSize: 44, color: 'primary.main', mb: 1 }} />
                <Typography variant="h6">Drag and drop your CSV file here</Typography>
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  or click to browse from your computer (.csv only)
                </Typography>
              </Box>

              {file && (
                <Box
                  sx={{
                    mt: 2.5,
                    p: 2,
                    border: '1px solid #E2E8F0',
                    borderRadius: 2,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                    <InsertDriveFileOutlined color="primary" />
                    <Box>
                      <Typography variant="subtitle2">{file.name}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {formatBytes(file.size)}
                      </Typography>
                    </Box>
                  </Box>
                  <Button
                    variant="contained"
                    onClick={handleUpload}
                    disabled={uploading || !selectedBatchId}
                  >
                    {uploading ? 'Uploading...' : 'Upload & Validate'}
                  </Button>
                </Box>
              )}

              {uploading && (
                <Box sx={{ mt: 2 }}>
                  <LinearProgress variant="determinate" value={uploadProgress} />
                  <Typography variant="caption" color="text.secondary">
                    Uploading: {uploadProgress}%
                  </Typography>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={5}>
          <Card>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Validation Summary
              </Typography>
              {batch ? (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="body2">Batch Status</Typography>
                    <StatusChip status={batch.status} />
                  </Box>
                  <Divider />
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="body2">Total Transaction Rows</Typography>
                    <Typography variant="subtitle2">{batch.total_transactions}</Typography>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="body2">Unique Vendors</Typography>
                    <Typography variant="subtitle2">{batch.total_vendors}</Typography>
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography variant="body2">Invalid Rows</Typography>
                    <Chip
                      size="small"
                      icon={batch.invalid_row_count > 0 ? <ErrorOutline /> : <CheckCircleOutline />}
                      label={batch.invalid_row_count}
                      color={batch.invalid_row_count > 0 ? 'error' : 'success'}
                    />
                  </Box>

                  {validationResult?.is_valid && (
                    <Button
                      variant="contained"
                      color="success"
                      fullWidth
                      sx={{ mt: 2 }}
                      onClick={handleProcess}
                      disabled={processing}
                    >
                      {processing ? 'Processing Aggregation...' : 'Process & Aggregate by Vendor'}
                    </Button>
                  )}

                  {batch.invalid_row_count > 0 && (
                    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 2 }}>
                      <Button
                        variant="outlined"
                        color="error"
                        onClick={() => navigate(`/batches/${batch.id}/validation`)}
                      >
                        Inspect Validation Report
                      </Button>
                      <Button
                        variant="text"
                        startIcon={<DownloadOutlined />}
                        onClick={handleDownloadErrors}
                      >
                        Download Error Report (CSV)
                      </Button>
                    </Box>
                  )}
                </Box>
              ) : (
                <Typography variant="body2">Select a batch to view validation metrics.</Typography>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}
