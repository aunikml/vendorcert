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
const PREVIEW_SCALE = 1.65; // px per mm -> 346.5px x 490px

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

function DraggableA4Canvas({ form, setForm, leftSrc, rightSrc, sigSrc, disabled }) {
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
    const w = Number(form[`${dragging.key}_width_mm`] || 30);
    const h = Number(form[`${dragging.key}_height_mm`] || 15);
    const nextX = Math.max(0, Math.min(A4_WIDTH_MM - w, Math.round((curX - dragging.offsetX) * 2) / 2));
    const nextY = Math.max(0, Math.min(A4_HEIGHT_MM - h, Math.round((curY - dragging.offsetY) * 2) / 2));
    setForm((prev) => ({
      ...prev,
      [`${dragging.key}_x_mm`]: nextX,
      [`${dragging.key}_y_mm`]: nextY,
    }));
  };

  const handlePointerUp = () => setDragging(null);

  const items = [
    { key: 'left_logo', label: 'Left Logo', src: leftSrc, color: '#FF5100' },
    { key: 'right_logo', label: 'Right Logo', src: rightSrc, color: '#455560' },
    { key: 'signature', label: 'Signature & Seal', src: sigSrc, color: '#6D68AF' },
  ];

  return (
    <Box>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 1 }}>
        A4 Page Preview (210mm × 297mm). Enable exact positioning and drag boxes or edit mm coordinates.
      </Typography>
      <Box
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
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
            {form.header_title}
          </Typography>
          <Typography variant="caption" display="block" sx={{ fontSize: '0.65rem' }}>
            {form.certificate_title}
          </Typography>
          <Box sx={{ border: '1px solid #94A3B8', height: 220, mt: 3, borderRadius: 0.5 }} />
        </Box>

        {items.map((item) => {
          const x = Number(form[`${item.key}_x_mm`] || 0) * PREVIEW_SCALE;
          const y = Number(form[`${item.key}_y_mm`] || 0) * PREVIEW_SCALE;
          const w = Number(form[`${item.key}_width_mm`] || 30) * PREVIEW_SCALE;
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
      .catch((err) => setError(extractApiError(err, 'Failed to load template.')))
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
      const textFields = [
        'name', 'header_title', 'header_subtitle', 'certificate_title',
        'serial_prefix', 'default_section_code', 'default_challan_bank',
        'default_challan_remarks', 'footer_note', 'certification_text',
        'signatory_name', 'signatory_designation', 'withholder_id',
        'signatory_contact', 'vds_withholder_name', 'vds_withholder_address',
        'vds_withholder_bin',
      ];
      textFields.forEach((k) => fd.append(k, form[k] || ''));
      fd.append('show_bin_id', String(Boolean(form.show_bin_id)));
      fd.append('use_custom_logo_positions', String(Boolean(form.use_custom_logo_positions)));

      const numFields = [
        'left_logo_x_mm', 'left_logo_y_mm', 'left_logo_width_mm', 'left_logo_height_mm',
        'right_logo_x_mm', 'right_logo_y_mm', 'right_logo_width_mm', 'right_logo_height_mm',
        'signature_x_mm', 'signature_y_mm', 'signature_width_mm', 'signature_height_mm',
      ];
      numFields.forEach((k) => fd.append(k, String(form[k] ?? 0)));
      fd.append('field_mapping', JSON.stringify(form.resolved_field_mapping || form.field_mapping || {}));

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
      notify('Certificate template & logo positions saved.', 'success');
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

  const leftPreview = leftLogoFile ? URL.createObjectURL(leftLogoFile) : (clearFlags.left ? null : form?.left_logo);
  const rightPreview = rightLogoFile ? URL.createObjectURL(rightLogoFile) : (clearFlags.right ? null : form?.right_logo);
  const sigPreview = sigFile ? URL.createObjectURL(sigFile) : (clearFlags.sig ? null : form?.signature_seal_image);

  return (
    <Box>
      <PageHeader
        title="Certificate Template & Logo Editor"
        subtitle="Upload logos, set exact X/Y positions (in mm), and customize Schedule 3 & VDS defaults"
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
                        { key: 'left_logo', title: 'Left Logo Position (mm)' },
                        { key: 'right_logo', title: 'Right Logo Position (mm)' },
                        { key: 'signature', title: 'Signature & Seal Position (mm)' },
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
                      <DraggableA4Canvas
                        form={form}
                        setForm={setForm}
                        leftSrc={leftPreview}
                        rightSrc={rightPreview}
                        sigSrc={sigPreview}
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
                    Schedule 3 Header & VDS Defaults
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
                  </Grid>
                  <Divider sx={{ my: 2 }} />
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    VDS (Mushak 6.6) Withholder Info
                  </Typography>
                  <TextField
                    label="Withholder Name"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.vds_withholder_name || ''}
                    onChange={(e) => setForm({ ...form, vds_withholder_name: e.target.value })}
                  />
                  <TextField
                    label="Withholder Address"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.vds_withholder_address || ''}
                    onChange={(e) => setForm({ ...form, vds_withholder_address: e.target.value })}
                  />
                  <TextField
                    label="Withholder BIN"
                    fullWidth
                    margin="normal"
                    disabled={!canEdit}
                    value={form.vds_withholder_bin || ''}
                    onChange={(e) => setForm({ ...form, vds_withholder_bin: e.target.value })}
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

            <Grid item xs={12}>
              <Card>
                <CardContent>
                  <Typography variant="h6" sx={{ mb: 0.5 }}>
                    Database Field Mapping (Schedule 3)
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                    Choose which database column is printed in each Schedule 3 certificate field.
                  </Typography>
                  <Grid container spacing={2}>
                    {[
                      { key: 'payee_name', label: '01. Name of the Payee' },
                      { key: 'payee_address', label: '02. Address of the Payee' },
                      { key: 'payee_tin', label: '04. 12-Digit TIN / ID' },
                      { key: 'details_of_payment', label: '06. Details of Payment' },
                      { key: 'amount_paid', label: '06. Amount Paid (Tk.)' },
                      { key: 'tax_deducted', label: '06. Amount of Tax Deducted (Tk.)' },
                      { key: 'row_remarks', label: '06. Remarks' },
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
