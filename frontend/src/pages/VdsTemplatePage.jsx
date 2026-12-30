import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Card,
  CardContent,
  Grid,
  TextField,
  MenuItem,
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

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const PREVIEW_SCALE = 1.65;

function ImageUploadBox({ label, currentUrl, selectedFile, onSelect, onClear, disabled }) {
  const previewSrc = selectedFile ? URL.createObjectURL(selectedFile) : currentUrl;

  return (
    <Box
      sx={{
        p: 2,
        border: '1px dashed #CBD5E1',
        borderRadius: 2,
        backgroundColor: '#F8F8F8',
        textAlign: 'center',
      }}
    >
      <Typography variant="subtitle2" sx={{ mb: 1 }}>
        {label}
      </Typography>
      {previewSrc ? (
        <Box sx={{ mb: 1.5 }}>
          <img src={previewSrc} alt={label} style={{ maxHeight: 72, maxWidth: '100%', objectFit: 'contain' }} />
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

function DraggableVdsA4Canvas({ form, setForm, centerSrc, sigSrc, footerSrc, disabled }) {
  const canvasRef = useRef(null);
  const [dragging, setDragging] = useState(null);

  const handlePointerDown = (key, e) => {
    if (disabled || !form.use_custom_logo_positions) return;
    e.preventDefault();
    const rect = canvasRef.current.getBoundingClientRect();
    const startX = (e.clientX - rect.left) / PREVIEW_SCALE;
    const startY = (e.clientY - rect.top) / PREVIEW_SCALE;
    setDragging({
      key,
      offsetX: startX - Number(form[`${key}_x_mm`] || 0),
      offsetY: startY - Number(form[`${key}_y_mm`] || 0),
    });
  };

  const handlePointerMove = (e) => {
    if (!dragging || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const curX = (e.clientX - rect.left) / PREVIEW_SCALE;
    const curY = (e.clientY - rect.top) / PREVIEW_SCALE;
    const w = Number(form[`${dragging.key}_width_mm`] || 20);
    const h = Number(form[`${dragging.key}_height_mm`] || 15);
    const nextX = Math.max(0, Math.min(A4_WIDTH_MM - w, Math.round((curX - dragging.offsetX) * 2) / 2));
    const nextY = Math.max(0, Math.min(A4_HEIGHT_MM - h, Math.round((curY - dragging.offsetY) * 2) / 2));
    setForm((prev) => ({
      ...prev,
      [`${dragging.key}_x_mm`]: nextX,
      [`${dragging.key}_y_mm`]: nextY,
    }));
  };

  const items = [
    { key: 'center_logo', label: 'Center Logo', src: centerSrc, color: '#FF5100' },
    { key: 'signature', label: 'Signature & Seal', src: sigSrc, color: '#6D68AF' },
    { key: 'footer_logo', label: 'Footer Logo', src: footerSrc, color: '#455560' },
  ];

  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
        A4 Page Preview (210mm × 297mm). Enable exact positioning and drag boxes or edit mm coordinates.
      </Typography>
      <Box
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDragging(null)}
        onPointerLeave={() => setDragging(null)}
        sx={{
          position: 'relative',
          width: A4_WIDTH_MM * PREVIEW_SCALE,
          height: A4_HEIGHT_MM * PREVIEW_SCALE,
          backgroundColor: '#FFFFFF',
          border: '1px solid #CBD5E1',
          boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          mx: 'auto',
          overflow: 'hidden',
          userSelect: 'none',
        }}
      >
        <Box sx={{ p: 2, textAlign: 'center', opacity: 0.35, pointerEvents: 'none', mt: 5 }}>
          <Typography variant="caption" fontWeight={700} display="block">
            {form.govt_header}
          </Typography>
          <Typography variant="caption" display="block" sx={{ fontSize: '0.65rem' }}>
            {form.certificate_title} ({form.form_code})
          </Typography>
          <Box sx={{ border: '1px solid #94A3B8', height: 210, mt: 3, borderRadius: 0.5 }} />
        </Box>

        {items.map((item) => {
          const x = Number(form[`${item.key}_x_mm`] || 0) * PREVIEW_SCALE;
          const y = Number(form[`${item.key}_y_mm`] || 0) * PREVIEW_SCALE;
          const w = Number(form[`${item.key}_width_mm`] || 20) * PREVIEW_SCALE;
          const h = Number(form[`${item.key}_height_mm`] || 15) * PREVIEW_SCALE;
          return (
            <Box
              key={item.key}
              onPointerDown={(e) => handlePointerDown(item.key, e)}
              sx={{
                position: 'absolute',
                left: x,
                top: y,
                width: w,
                height: h,
                border: `1.5px dashed ${item.color}`,
                backgroundColor: 'rgba(255,255,255,0.85)',
                cursor: form.use_custom_logo_positions && !disabled ? 'grab' : 'default',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              {item.src ? (
                <img src={item.src} alt={item.label} style={{ width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }} />
              ) : (
                <Typography variant="caption" sx={{ fontSize: '0.6rem', color: item.color, fontWeight: 700 }}>
                  {item.label}
                </Typography>
              )}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

export default function VdsTemplatePage() {
  const [form, setForm] = useState(null);
  const [centerFile, setCenterFile] = useState(null);
  const [sigFile, setSigFile] = useState(null);
  const [footerFile, setFooterFile] = useState(null);
  const [clearFlags, setClearFlags] = useState({ center: false, sig: false, footer: false });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const navigate = useNavigate();

  const canEdit = hasPermission('vds_certificate.change_vdstemplate');

  useEffect(() => {
    setLoading(true);
    apiClient
      .get('/vds-certificates/template/')
      .then((res) => setForm(res.data))
      .catch((err) => setError(extractApiError(err, 'Failed to load VDS template.')))
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const fd = new FormData();
      const textFields = [
        'name', 'form_code', 'govt_header', 'nbr_header', 'certificate_title',
        'rule_subtitle', 'withholder_name', 'withholder_address', 'withholder_bin',
        'serial_prefix', 'certification_body', 'footnote_text',
        'signatory_name', 'signatory_designation',
      ];
      textFields.forEach((k) => fd.append(k, form[k] || ''));
      fd.append('use_custom_logo_positions', String(Boolean(form.use_custom_logo_positions)));

      const numFields = [
        'center_logo_x_mm', 'center_logo_y_mm', 'center_logo_width_mm', 'center_logo_height_mm',
        'signature_x_mm', 'signature_y_mm', 'signature_width_mm', 'signature_height_mm',
        'footer_logo_x_mm', 'footer_logo_y_mm', 'footer_logo_width_mm', 'footer_logo_height_mm',
      ];
      numFields.forEach((k) => fd.append(k, String(form[k] ?? 0)));
      fd.append('field_mapping', JSON.stringify(form.resolved_field_mapping || form.field_mapping || {}));

      if (centerFile) fd.append('center_logo', centerFile);
      if (sigFile) fd.append('signature_seal_image', sigFile);
      if (footerFile) fd.append('footer_logo', footerFile);
      if (clearFlags.center) fd.append('clear_center_logo', 'true');
      if (clearFlags.sig) fd.append('clear_signature_seal_image', 'true');
      if (clearFlags.footer) fd.append('clear_footer_logo', 'true');

      const res = await apiClient.patch('/vds-certificates/template/', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setForm(res.data);
      setCenterFile(null);
      setSigFile(null);
      setFooterFile(null);
      setClearFlags({ center: false, sig: false, footer: false });
      notify('VDS Certificate (Mushak 6.6) template saved.', 'success');
    } catch (err) {
      setError(extractApiError(err, 'Failed to save VDS template.'));
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewPdf = async () => {
    try {
      const res = await apiClient.get('/vds-certificates/template/preview-pdf/', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      notify(extractApiError(err, 'Failed to generate VDS preview PDF.'), 'error');
    }
  };

  if (loading) {
    return (
      <Box sx={{ p: 4, textAlign: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  const centerPreview = centerFile ? URL.createObjectURL(centerFile) : (clearFlags.center ? null : form?.center_logo);
  const sigPreview = sigFile ? URL.createObjectURL(sigFile) : (clearFlags.sig ? null : form?.signature_seal_image);
  const footerPreview = footerFile ? URL.createObjectURL(footerFile) : (clearFlags.footer ? null : form?.footer_logo);

  return (
    <Box>
      <PageHeader
        title="VDS Certificate (Mushak 6.6) — Template Editor"
        subtitle="Dedicated template for Mushak 6.6 with top-center logo, signature/seal, and exact A4 positioning"
        actions={
          <>
            <Button variant="outlined" startIcon={<ArrowBackOutlined />} onClick={() => navigate('/vds-certificates')}>
              Back to VDS Certificates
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
                    VDS Logos & Signature
                  </Typography>
                  <Grid container spacing={2.5}>
                    <Grid item xs={12} md={4}>
                      <ImageUploadBox
                        label="Top-Center Logo (Govt / NBR Emblem)"
                        currentUrl={clearFlags.center ? null : form.center_logo}
                        selectedFile={centerFile}
                        disabled={!canEdit}
                        onSelect={(f) => {
                          setCenterFile(f);
                          setClearFlags((c) => ({ ...c, center: false }));
                        }}
                        onClear={() => {
                          setCenterFile(null);
                          setClearFlags((c) => ({ ...c, center: true }));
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
                    <Grid item xs={12} md={4}>
                      <ImageUploadBox
                        label="Footer Organization Logo (e.g. BRAC IED)"
                        currentUrl={clearFlags.footer ? null : form.footer_logo}
                        selectedFile={footerFile}
                        disabled={!canEdit}
                        onSelect={(f) => {
                          setFooterFile(f);
                          setClearFlags((c) => ({ ...c, footer: false }));
                        }}
                        onClear={() => {
                          setFooterFile(null);
                          setClearFlags((c) => ({ ...c, footer: true }));
                        }}
                      />
                    </Grid>
                  </Grid>
                </CardContent>
              </Card>
            </Grid>

            <Grid item xs={12}>
              <Card>
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', mb: 2 }}>
                    <Typography variant="h6">Exact Logo & Signature Position (A4 mm)</Typography>
                    <FormControlLabel
                      control={
                        <Switch
                          disabled={!canEdit}
                          checked={Boolean(form.use_custom_logo_positions)}
                          onChange={(e) => setForm({ ...form, use_custom_logo_positions: e.target.checked })}
                        />
                      }
                      label="Use Exact X / Y Positioning"
                    />
                  </Box>

                  <Grid container spacing={3} alignItems="flex-start">
                    <Grid item xs={12} md={7}>
                      {[
                        { key: 'center_logo', title: 'Top-Center Logo Position (mm)' },
                        { key: 'signature', title: 'Signature & Seal Position (mm)' },
                        { key: 'footer_logo', title: 'Footer Logo Position (mm)' },
                      ].map((grp) => (
                        <Box key={grp.key} sx={{ mb: 2.5 }}>
                          <Typography variant="subtitle2" sx={{ mb: 1 }}>
                            {grp.title}
                          </Typography>
                          <Grid container spacing={1.5}>
                            {['x_mm', 'y_mm', 'width_mm', 'height_mm'].map((axis) => (
                              <Grid item xs={6} sm={3} key={axis}>
                                <TextField
                                  label={axis.replace('_mm', '').toUpperCase() + ' (mm)'}
                                  type="number"
                                  size="small"
                                  fullWidth
                                  disabled={!canEdit || !form.use_custom_logo_positions}
                                  inputProps={{ step: '0.5', min: '0', max: '297' }}
                                  value={form[`${grp.key}_${axis}`] ?? 0}
                                  onChange={(e) =>
                                    setForm({ ...form, [`${grp.key}_${axis}`]: parseFloat(e.target.value) || 0 })
                                  }
                                />
                              </Grid>
                            ))}
                          </Grid>
                        </Box>
                      ))}
                    </Grid>
                    <Grid item xs={12} md={5}>
                      <DraggableVdsA4Canvas
                        form={form}
                        setForm={setForm}
                        centerSrc={centerPreview}
                        sigSrc={sigPreview}
                        footerSrc={footerPreview}
                        disabled={!canEdit}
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
                    Mushak 6.6 Header & Withholder Info
                  </Typography>
                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Form Code"
                        fullWidth
                        margin="normal"
                        disabled={!canEdit}
                        value={form.form_code || ''}
                        onChange={(e) => setForm({ ...form, form_code: e.target.value })}
                      />
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <TextField
                        label="Serial Prefix"
                        fullWidth
                        margin="normal"
                        disabled={!canEdit}
                        value={form.serial_prefix || ''}
                        onChange={(e) => setForm({ ...form, serial_prefix: e.target.value })}
                      />
                    </Grid>
                  </Grid>
                  <TextField
                    label="Government Header"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.govt_header || ''}
                    onChange={(e) => setForm({ ...form, govt_header: e.target.value })}
                  />
                  <TextField
                    label="NBR Header"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.nbr_header || ''}
                    onChange={(e) => setForm({ ...form, nbr_header: e.target.value })}
                  />
                  <TextField
                    label="Certificate Title"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.certificate_title || ''}
                    onChange={(e) => setForm({ ...form, certificate_title: e.target.value })}
                  />
                  <TextField
                    label="Rule Subtitle"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.rule_subtitle || ''}
                    onChange={(e) => setForm({ ...form, rule_subtitle: e.target.value })}
                  />
                  <Divider sx={{ my: 2 }} />
                  <TextField
                    label="Withholder Entity Name"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.withholder_name || ''}
                    onChange={(e) => setForm({ ...form, withholder_name: e.target.value })}
                  />
                  <TextField
                    label="Withholder Address"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.withholder_address || ''}
                    onChange={(e) => setForm({ ...form, withholder_address: e.target.value })}
                  />
                  <TextField
                    label="Withholder BIN"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.withholder_bin || ''}
                    onChange={(e) => setForm({ ...form, withholder_bin: e.target.value })}
                  />
                </CardContent>
              </Card>
            </Grid>

            <Grid item xs={12} md={6}>
              <Card sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="h6" sx={{ mb: 2 }}>
                    Certification Text & Signatory
                  </Typography>
                  <TextField
                    label="Certification Paragraph (Bengali)"
                    fullWidth
                    multiline
                    rows={4}
                    margin="normal"
                    disabled={!canEdit}
                    value={form.certification_body || ''}
                    onChange={(e) => setForm({ ...form, certification_body: e.target.value })}
                  />
                  <TextField
                    label="Footnote"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.footnote_text || ''}
                    onChange={(e) => setForm({ ...form, footnote_text: e.target.value })}
                  />
                  <Divider sx={{ my: 2 }} />
                  <TextField
                    label="Signatory Name"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.signatory_name || ''}
                    onChange={(e) => setForm({ ...form, signatory_name: e.target.value })}
                  />
                  <TextField
                    label="Signatory Designation"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.signatory_designation || ''}
                    onChange={(e) => setForm({ ...form, signatory_designation: e.target.value })}
                  />
                </CardContent>
              </Card>
            </Grid>

            <Grid item xs={12}>
              <Card>
                <CardContent>
                  <Typography variant="h6" sx={{ mb: 0.5 }}>
                    Database Field Mapping (Mushak 6.6)
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                    Choose which database column is printed in each VDS Certificate (Mushak 6.6) field.
                  </Typography>
                  <Grid container spacing={2}>
                    {[
                      { key: 'supplier_name', label: '(২) Supplier Name' },
                      { key: 'supplier_bin', label: '(৩) Supplier BIN' },
                      { key: 'supply_value', label: '(৬) Total Supply Value (Tk.)' },
                      { key: 'vat_amount', label: '(৭) VAT Amount (Tk.)' },
                      { key: 'vds_deducted', label: '(৮) VDS Deducted (Tk.)' },
                    ].map((slot) => {
                      const opts = form.available_field_options?.[slot.key] || [];
                      const curVal = form.resolved_field_mapping?.[slot.key] || '';
                      return (
                        <Grid item xs={12} sm={6} md={4} key={slot.key}>
                          <TextField
                            select
                            label={slot.label}
                            fullWidth
                            size="small"
                            disabled={!canEdit}
                            value={curVal}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                resolved_field_mapping: {
                                  ...(form.resolved_field_mapping || {}),
                                  [slot.key]: e.target.value,
                                },
                              })
                            }
                          >
                            {opts.map((o) => (
                              <MenuItem key={o.value} value={o.value}>
                                {o.label}
                              </MenuItem>
                            ))}
                          </TextField>
                        </Grid>
                      );
                    })}
                  </Grid>
                </CardContent>
              </Card>
            </Grid>
          </Grid>

          {canEdit && (
            <Box sx={{ mt: 3, display: 'flex', gap: 2 }}>
              <Button type="submit" variant="contained" size="large" disabled={saving}>
                {saving ? 'Saving Template...' : 'Save VDS Template'}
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
