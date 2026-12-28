import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Card, CardContent, TextField, MenuItem, Button, Grid, Alert } from '@mui/material';
import apiClient, { extractApiError } from '../api/client';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';
import { MONTH_NAMES } from '../utils/format';

export default function CreateBatchPage() {
  const now = new Date();
  const [reportingMonth, setReportingMonth] = useState(now.getMonth() + 1);
  const [reportingYear, setReportingYear] = useState(now.getFullYear());
  const [financialYear, setFinancialYear] = useState(`${now.getFullYear()}-${now.getFullYear() + 1}`);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const { notify } = useNotification();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiClient.post('/batches/', {
        reporting_month: Number(reportingMonth),
        reporting_year: Number(reportingYear),
        financial_year: financialYear.trim(),
      });
      notify(`Created batch ${res.data.batch_reference}`, 'success');
      navigate(`/batches/${res.data.id}/upload`);
    } catch (err) {
      setError(extractApiError(err, 'Failed to create monthly batch.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title="Create New Batch"
        subtitle="Initialize an independent monthly processing batch before uploading CSV transactions"
      />

      <Card sx={{ maxWidth: 640 }}>
        <CardContent>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          <Box component="form" onSubmit={handleSubmit}>
            <Grid container spacing={2.5}>
              <Grid item xs={12} sm={6}>
                <TextField
                  select
                  label="Reporting Month"
                  fullWidth
                  required
                  value={reportingMonth}
                  onChange={(e) => setReportingMonth(e.target.value)}
                >
                  {MONTH_NAMES.map((name, idx) => (
                    <MenuItem key={name} value={idx + 1}>
                      {name}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Reporting Year"
                  type="number"
                  fullWidth
                  required
                  value={reportingYear}
                  onChange={(e) => setReportingYear(e.target.value)}
                  inputProps={{ min: 2000, max: 2100 }}
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  label="Financial Year"
                  fullWidth
                  required
                  placeholder="e.g. 2026-2027"
                  value={financialYear}
                  onChange={(e) => setFinancialYear(e.target.value)}
                />
              </Grid>
            </Grid>

            <Box sx={{ display: 'flex', gap: 1.5, mt: 3 }}>
              <Button type="submit" variant="contained" disabled={submitting}>
                {submitting ? 'Creating...' : 'Create & Proceed to Upload'}
              </Button>
              <Button variant="outlined" color="inherit" onClick={() => navigate('/batches')}>
                Cancel
              </Button>
            </Box>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
}
