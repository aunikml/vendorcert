import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Card,
  CardContent,
  Grid,
  TextField,
  Button,
  Typography,
  Divider,
  Alert,
  CircularProgress,
  Switch,
  FormControlLabel,
} from '@mui/material';
import { UploadOutlined, DeleteOutline, PictureAsPdfOutlined, ArrowBackOutlined } from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';

function ImageUploadBox({ label, currentUrl, selectedFile, onSelect, onClear, disabled }) {
  const previewSrc = selectedFile ? URL.createObjectURL(selectedFile) : currentUrl;

  return (
    <Box
      sx={{
        p: 2,
        border: '1px dashed #CBD5E1',
        borderRadius: 2,
        backgroundColor: '#F8FAFC',
        textAlign: 'center',
      }}
    >
      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        {label}
      </Typography>
      {previewSrc ? (
        <Box sx={{ mb: 1.5 }}>
          <img
            src={previewSrc}
            alt={label}
            style={{ maxHeight: 72, maxWidth: '100%', objectFit: 'contain' }}
          />
        </Box>
      ) : (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1.5 }}>
          No image uploaded
        </Typography>
      )}
      <Box sx={{ display: 'flex', justifyContent: 'center', gap: 1 }}>
        <Button component="label" size="small" variant="outlined" startIcon={<UploadOutlined />} disabled={disabled}>
          Upload
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(e) => onSelect(e.target.files?.[0] || null)}
          />
        </Button>
        {(currentUrl || selectedFile) && (
          <Button size="small" color="error" startIcon={<DeleteOutline />} onClick={onClear} disabled={disabled}>
            Remove
          </Button>
        )}
      </Box>
    </Box>
  );
}

export default function Schedule3TemplatePage() {
  const [form, setForm] = useState(null);
  const [leftLogoFile, setLeftLogoFile] = useState(null);
  const [rightLogoFile, setRightLogoFile] = useState(null);
  const [sigFile, setSigFile] = useState(null);
  const [clearFlags, setClearFlags] = useState({ left: false, right: false, sig: false });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();

  const canEdit = hasPermission('S3_TDS.change_schedule3template');

  const fetchTemplate = () => {
    setLoading(true);
    apiClient
      .get('/s3-tds/template/')
      .then((res) => {
        setForm(res.data);
        setLeftLogoFile(null);
        setRightLogoFile(null);
        setSigFile(null);
        setClearFlags({ left: false, right: false, sig: false });
      })
      .catch((err) => setError(extractApiError(err, 'Failed to load Schedule 3 template.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchTemplate();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const fd = new FormData();
      fd.append('name', form.name || 'Default Schedule 3 Template');
      fd.append('header_title', form.header_title || '');
      fd.append('header_subtitle', form.header_subtitle || '');
      fd.append('certificate_title', form.certificate_title || '');
      fd.append('serial_prefix', form.serial_prefix || '');
      fd.append('default_section_code', form.default_section_code || '');
      fd.append('default_challan_bank', form.default_challan_bank || '');
      fd.append('default_challan_remarks', form.default_challan_remarks || '');
      fd.append('footer_note', form.footer_note || '');
      fd.append('certification_text', form.certification_text || '');
      fd.append('signatory_name', form.signatory_name || '');
      fd.append('signatory_designation', form.signatory_designation || '');
      fd.append('withholder_id', form.withholder_id || '');
      fd.append('signatory_contact', form.signatory_contact || '');
      fd.append('show_bin_id', String(Boolean(form.show_bin_id)));

      if (leftLogoFile) fd.append('left_logo', leftLogoFile);
      if (rightLogoFile) fd.append('right_logo', rightLogoFile);
      if (sigFile) fd.append('signature_seal_image', sigFile);
      if (clearFlags.left) fd.append('clear_left_logo', 'true');
      if (clearFlags.right) fd.append('clear_right_logo', 'true');
      if (clearFlags.sig) fd.append('clear_signature_seal_image', 'true');

      const res = await apiClient.patch('/s3-tds/template/', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setForm(res.data);
      setLeftLogoFile(null);
      setRightLogoFile(null);
      setSigFile(null);
      setClearFlags({ left: false, right: false, sig: false });
      notify('Schedule 3 template saved.', 'success');
    } catch (err) {
      setError(extractApiError(err, 'Failed to save template.'));
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewPdf = async () => {
    try {
      const res = await apiClient.get('/s3-tds/template/preview-pdf/', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      notify(extractApiError(err, 'Failed to generate preview PDF.'), 'error');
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
        title="Schedule 3 — Template Editor"
        subtitle="Customize header logos, titles, signatory details, and signature & seal image"
        actions={
          <>
            <Button variant="outlined" startIcon={<ArrowBackOutlined />} onClick={() => navigate('/s3-tds')}>
              Back to Schedule 3
            </Button>
            <Button variant="outlined" startIcon={<PictureAsPdfOutlined />} onClick={handlePreviewPdf}>
              Preview Sample PDF
            </Button>
          </>
        }
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {form && (
        <Box component="form" onSubmit={handleSave}>
          <Grid container spacing={3}>
            <Grid item xs={12}>
              <Card>
                <CardContent>
                  <Typography variant="h6" sx={{ mb: 2 }}>
                    Logos & Signature Image
                  </Typography>
                  <Grid container spacing={2.5}>
                    <Grid item xs={12} md={4}>
                      <ImageUploadBox
                        label="Top-Left Logo (e.g. BIED)"
                        currentUrl={clearFlags.left ? null : form.left_logo}
                        selectedFile={leftLogoFile}
                        disabled={!canEdit}
                        onSelect={(f) => {
                          setLeftLogoFile(f);
                          setClearFlags((c) => ({ ...c, left: false }));
                        }}
                        onClear={() => {
                          setLeftLogoFile(null);
                          setClearFlags((c) => ({ ...c, left: true }));
                        }}
                      />
                    </Grid>
                    <Grid item xs={12} md={4}>
                      <ImageUploadBox
                        label="Top-Right Logo (e.g. BRAC University)"
                        currentUrl={clearFlags.right ? null : form.right_logo}
                        selectedFile={rightLogoFile}
                        disabled={!canEdit}
                        onSelect={(f) => {
                          setRightLogoFile(f);
                          setClearFlags((c) => ({ ...c, right: false }));
                        }}
                        onClear={() => {
                          setRightLogoFile(null);
                          setClearFlags((c) => ({ ...c, right: true }));
                        }}
                      />
                    </Grid>
                    <Grid item xs={12} md={4}>
                      <ImageUploadBox
                        label="Signature & Seal (PNG)"
                        currentUrl={clearFlags.sig ? null : form.signature_seal_image}
                        selectedFile={sigFile}
                        disabled={!canEdit}
                        onSelect={(f) => {
                          setSigFile(f);
                          setClearFlags((c) => ({ ...c, sig: false }));
                        }}
                        onClear={() => {
                          setSigFile(null);
                          setClearFlags((c) => ({ ...c, sig: true }));
                        }}
                      />
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>
            </Grid>

            <Grid item xs={12} md={6}>
              <Card sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="h6" sx={{ mb: 2 }}>
                    Header & Defaults
                  </Typography>
                  <TextField
                    label="Header Title"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.header_title || ''}
                    onChange={(e) => setForm({ ...form, header_title: e.target.value })}
                  />
                  <TextField
                    label="Header Subtitle"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.header_subtitle || ''}
                    onChange={(e) => setForm({ ...form, header_subtitle: e.target.value })}
                  />
                  <TextField
                    label="Certificate Title"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.certificate_title || ''}
                    onChange={(e) => setForm({ ...form, certificate_title: e.target.value })}
                  />
                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Serial No. Prefix"
                        fullWidth
                        margin="normal"
                        disabled={!canEdit}
                        value={form.serial_prefix || ''}
                        onChange={(e) => setForm({ ...form, serial_prefix: e.target.value })}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Default Section"
                        fullWidth
                        margin="normal"
                        disabled={!canEdit}
                        value={form.default_section_code || ''}
                        onChange={(e) => setForm({ ...form, default_section_code: e.target.value })}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Default Challan Bank"
                        fullWidth
                        margin="normal"
                        disabled={!canEdit}
                        value={form.default_challan_bank || ''}
                        onChange={(e) => setForm({ ...form, default_challan_bank: e.target.value })}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Default Challan Remarks"
                        fullWidth
                        margin="normal"
                        disabled={!canEdit}
                        value={form.default_challan_remarks || ''}
                        onChange={(e) => setForm({ ...form, default_challan_remarks: e.target.value })}
                      />
                    </Grid>
                  </Grid>
                  <FormControlLabel
                    sx={{ mt: 1 }}
                    control={
                      <Switch
                        disabled={!canEdit}
                        checked={Boolean(form.show_bin_id)}
                        onChange={(e) => setForm({ ...form, show_bin_id: e.target.checked })}
                      />
                    }
                    label="Show Vendor BIN ID on template"
                  />
                </CardContent>
              </Card>
            </Grid>

            <Grid item xs={12} md={6}>
              <Card sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="h6" sx={{ mb: 2 }}>
                    Footer & Issuing Signatory
                  </Typography>
                  <TextField
                    label="NBR Footnote"
                    fullWidth
                    multiline
                    rows={2}
                    margin="normal"
                    disabled={!canEdit}
                    value={form.footer_note || ''}
                    onChange={(e) => setForm({ ...form, footer_note: e.target.value })}
                  />
                  <TextField
                    label="Certification Statement"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.certification_text || ''}
                    onChange={(e) => setForm({ ...form, certification_text: e.target.value })}
                  />
                  <Divider sx={{ my: 2 }} />
                  <TextField
                    label="Name of Person Issuing Certificate"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.signatory_name || ''}
                    onChange={(e) => setForm({ ...form, signatory_name: e.target.value })}
                  />
                  <TextField
                    label="Designation"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.signatory_designation || ''}
                    onChange={(e) => setForm({ ...form, signatory_designation: e.target.value })}
                  />
                  <TextField
                    label="Withholder Identification Number"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.withholder_id || ''}
                    onChange={(e) => setForm({ ...form, withholder_id: e.target.value })}
                  />
                  <TextField
                    label="Phone & E-mail"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.signatory_contact || ''}
                    onChange={(e) => setForm({ ...form, signatory_contact: e.target.value })}
                  />
                </CardContent>
              </Card>
            </Grid>
          </Grid>

          {canEdit && (
            <Box sx={{ mt: 3, display: 'flex', gap: 2 }}>
              <Button type="submit" variant="contained" size="large" disabled={saving}>
                {saving ? 'Saving Template...' : 'Save Template'}
              </Button>
              <Button variant="outlined" size="large" startIcon={<PictureAsPdfOutlined />} onClick={handlePreviewPdf}>
                Preview Sample PDF
              </Button>
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}
