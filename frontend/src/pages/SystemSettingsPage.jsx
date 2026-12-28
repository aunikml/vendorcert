import React, { useEffect, useState } from 'react';
import {
  Box,
  Card,
  CardContent,
  Grid,
  TextField,
  Button,
  Switch,
  FormControlLabel,
  Alert,
  CircularProgress,
  Typography,
  Divider,
} from '@mui/material';
import apiClient, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';

export default function SystemSettingsPage() {
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const canEdit = hasPermission('organizations.change_organization');

  useEffect(() => {
    apiClient
      .get('/organizations/settings/')
      .then((res) => setForm(res.data))
      .catch((err) => setError(extractApiError(err, 'Failed to load system settings.')))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiClient.patch('/organizations/settings/', {
        name: form.name,
        code: form.code,
        email: form.email,
        phone: form.phone,
        tax_id: form.tax_id,
        address: form.address,
        default_financial_year_start_month: Number(form.default_financial_year_start_month),
        segregation_of_duties_enabled: form.segregation_of_duties_enabled,
        max_upload_size_mb: Number(form.max_upload_size_mb),
      });
      setForm(res.data);
      notify('System settings updated.', 'success');
    } catch (err) {
      notify(extractApiError(err, 'Failed to save system settings.'), 'error');
    } finally {
      setSaving(false);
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
        title="System Settings"
        subtitle="Configure organization profile, upload limits, and segregation-of-duties policy"
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {form && (
        <Card sx={{ maxWidth: 820 }}>
          <CardContent>
            <Box component="form" onSubmit={handleSave}>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Organization Details
              </Typography>
              <Grid container spacing={2}>
                <Grid item xs={12} sm={8}>
                  <TextField
                    label="Organization Name"
                    fullWidth
                    disabled={!canEdit}
                    value={form.name || ''}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </Grid>
                <Grid item xs={12} sm={4}>
                  <TextField
                    label="Organization Code"
                    fullWidth
                    disabled={!canEdit}
                    value={form.code || ''}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    label="Email"
                    fullWidth
                    disabled={!canEdit}
                    value={form.email || ''}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    label="Phone"
                    fullWidth
                    disabled={!canEdit}
                    value={form.phone || ''}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    label="Tax ID"
                    fullWidth
                    disabled={!canEdit}
                    value={form.tax_id || ''}
                    onChange={(e) => setForm({ ...form, tax_id: e.target.value })}
                  />
                </Grid>
                <Grid item xs={12} sm={6}>
                  <TextField
                    label="Max CSV Upload Size (MB)"
                    type="number"
                    fullWidth
                    disabled={!canEdit}
                    value={form.max_upload_size_mb || 25}
                    onChange={(e) => setForm({ ...form, max_upload_size_mb: e.target.value })}
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    label="Address"
                    fullWidth
                    multiline
                    rows={2}
                    disabled={!canEdit}
                    value={form.address || ''}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                  />
                </Grid>
              </Grid>

              <Divider sx={{ my: 3 }} />
              <Typography variant="h6" sx={{ mb: 1 }}>
                Governance & Controls
              </Typography>
              <FormControlLabel
                control={
                  <Switch
                    disabled={!canEdit}
                    checked={Boolean(form.segregation_of_duties_enabled)}
                    onChange={(e) =>
                      setForm({ ...form, segregation_of_duties_enabled: e.target.checked })
                    }
                  />
                }
                label="Enforce Segregation of Duties (prevent users from approving their own uploaded batches)"
              />

              {canEdit && (
                <Box sx={{ mt: 3 }}>
                  <Button type="submit" variant="contained" disabled={saving}>
                    {saving ? 'Saving...' : 'Save Settings'}
                  </Button>
                </Box>
              )}
            </Box>
          </CardContent>
        </Card>
      )}
    </Box>
  );
}
