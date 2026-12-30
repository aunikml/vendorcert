import React, { useEffect, useState, useCallback, useRef } from 'react';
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
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Grid,
  Alert,
  CircularProgress,
  Typography,
  LinearProgress,
  Divider,
} from '@mui/material';
import {
  AddOutlined,
  EditOutlined,
  DeleteOutline,
  VerifiedOutlined,
  VisibilityOutlined,
  CloudUploadOutlined,
  InsertDriveFileOutlined,
  TableChartOutlined,
  UploadFileOutlined,
} from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';
import StatusChip from '../components/StatusChip';
import ConfirmDialog from '../components/ConfirmDialog';
import EmptyState from '../components/EmptyState';
import CreateCertificateDialog from '../components/CreateCertificateDialog';
import ExcelImportDialog from '../components/ExcelImportDialog';
import { formatBytes, MONTH_NAMES } from '../utils/format';

const EMPTY_FORM = {
  vendor_code: '',
  vendor_name: '',
  status: 'active',
  email: '',
  phone: '',
  tax_id: '',
  bin_id: '',
  address: '',
  account_number: '',
  bank_name: '',
  branch_name: '',
  routing_number: '',
  account_name: '',
};

export default function VendorDirectoryPage() {
  const [vendors, setVendors] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [ordering, setOrdering] = useState('vendor_name');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [certVendor, setCertVendor] = useState(null);
  const [deletingVendor, setDeletingVendor] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // CSV Upload dialog state
  const now = new Date();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadMonth, setUploadMonth] = useState(now.getMonth() + 1);
  const [uploadYear, setUploadYear] = useState(now.getFullYear());
  const [csvFile, setCsvFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [validationErrors, setValidationErrors] = useState([]);
  const [excelOpen, setExcelOpen] = useState(false);
  const fileInputRef = useRef(null);
  const [vendorUploadOpen, setVendorUploadOpen] = useState(false);
  const [vendorUploadFile, setVendorUploadFile] = useState(null);
  const [vendorUploading, setVendorUploading] = useState(false);
  const [vendorUploadError, setVendorUploadError] = useState('');
  const vendorFileInputRef = useRef(null);

  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const fetchVendors = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get('/vendors/', {
        params: {
          page: page + 1,
          search: search.trim() || undefined,
          status: statusFilter || undefined,
          ordering,
        },
      });
      setVendors(res.data.results || []);
      setCount(res.data.count || 0);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load vendors.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, ordering]);

  useEffect(() => {
    fetchVendors();
  }, [fetchVendors]);

  const openCreate = () => {
    setEditingVendor(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const openEdit = (v) => {
    setEditingVendor(v);
    setForm({
      vendor_code: v.vendor_code || '',
      vendor_name: v.vendor_name || '',
      status: v.status || 'active',
      email: v.email || '',
      phone: v.phone || '',
      tax_id: v.tax_id || '',
      bin_id: v.bin_id || '',
      address: v.address || '',
      account_number: v.account_number || '',
      bank_name: v.bank_name || '',
      branch_name: v.branch_name || '',
      routing_number: v.routing_number || '',
      account_name: v.account_name || '',
    });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      if (editingVendor) {
        await apiClient.patch(`/vendors/${editingVendor.id}/`, form);
        notify('Vendor updated successfully.', 'success');
      } else {
        await apiClient.post('/vendors/', form);
        notify('Vendor created successfully.', 'success');
      }
      setDialogOpen(false);
      fetchVendors();
    } catch (err) {
      notify(extractApiError(err, 'Failed to save vendor.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deletingVendor) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/vendors/${deletingVendor.id}/`);
      notify(`Deleted vendor ${deletingVendor.vendor_name}.`, 'success');
      setDeletingVendor(null);
      fetchVendors();
    } catch (err) {
      notify(extractApiError(err, 'Failed to delete vendor.'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleCsvSelect = (chosen) => {
    if (!chosen) return;
    if (!chosen.name.toLowerCase().endsWith('.csv')) {
      setUploadError('Please select a valid .csv file.');
      return;
    }
    setUploadError('');
    setValidationErrors([]);
    setCsvFile(chosen);
  };

  const handleCsvUpload = async () => {
    if (!csvFile) return;
    setUploading(true);
    setUploadError('');
    setValidationErrors([]);
    setUploadProgress(0);
    const fd = new FormData();
    fd.append('file', csvFile);
    fd.append('reporting_month', String(uploadMonth));
    fd.append('reporting_year', String(uploadYear));
    try {
      const res = await apiClient.post('/vendors/upload-csv/', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) setUploadProgress(Math.round((evt.loaded * 100) / evt.total));
        },
      });
      notify(
        `Imported ${res.data.total_transactions} transactions across ${res.data.total_vendors} vendors.`,
        'success'
      );
      setUploadOpen(false);
      setCsvFile(null);
      fetchVendors();
    } catch (err) {
      setUploadError(extractApiError(err, 'CSV upload failed.'));
      if (err?.response?.data?.errors) {
        setValidationErrors(err.response.data.errors);
      }
    } finally {
      setUploading(false);
    }
  };

  const handleVendorMasterUpload = async () => {
    if (!vendorUploadFile) {
      setVendorUploadError('Please select a .xlsx or .csv vendor file.');
      return;
    }
    setVendorUploading(true);
    setVendorUploadError('');
    try {
      const formData = new FormData();
      formData.append('file', vendorUploadFile);
      const res = await apiClient.post('/vendors/upload-vendors/', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      notify(res.data.detail || 'Vendors imported successfully.', 'success');
      setVendorUploadOpen(false);
      setVendorUploadFile(null);
      fetchVendors();
    } catch (err) {
      setVendorUploadError(extractApiError(err, 'Vendor upload failed.'));
    } finally {
      setVendorUploading(false);
    }
  };

  return (
    <Box>
      <PageHeader
        title="Vendor Directory"
        subtitle="Manage vendor records, reference codes, and statuses"
        actions={
          hasPermission('vendors.add_vendor') && (
            <>
              <Button
                variant="outlined"
                startIcon={<TableChartOutlined />}
                onClick={() => setExcelOpen(true)}
              >
                Upload Excel (.xlsx)
              </Button>
              <Button
                variant="outlined"
                startIcon={<CloudUploadOutlined />}
                onClick={() => {
                  setCsvFile(null);
                  setUploadError('');
                  setValidationErrors([]);
                  setUploadOpen(true);
                }}
              >
                Upload CSV
              </Button>
              <Button
                variant="outlined"
                startIcon={<UploadFileOutlined />}
                onClick={() => {
                  setVendorUploadFile(null);
                  setVendorUploadError('');
                  setVendorUploadOpen(true);
                }}
              >
                Upload Vendors
              </Button>
              <Button variant="contained" startIcon={<AddOutlined />} onClick={openCreate}>
                Add Vendor
              </Button>
            </>
          )
        }
      />

      <Card sx={{ mb: 3 }}>
        <CardContent sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          <TextField
            label="Search vendor name or code"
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
            sx={{ minWidth: 160 }}
          >
            <MenuItem value="">All</MenuItem>
            <MenuItem value="active">Active</MenuItem>
            <MenuItem value="inactive">Inactive</MenuItem>
            <MenuItem value="suspended">Suspended</MenuItem>
          </TextField>
          <TextField
            select
            label="Sort By"
            size="small"
            value={ordering}
            onChange={(e) => {
              setPage(0);
              setOrdering(e.target.value);
            }}
            sx={{ minWidth: 180 }}
          >
            <MenuItem value="vendor_name">Name (A–Z)</MenuItem>
            <MenuItem value="-vendor_name">Name (Z–A)</MenuItem>
            <MenuItem value="vendor_code">Code (Asc)</MenuItem>
            <MenuItem value="-created_at">Newest First</MenuItem>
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
        ) : vendors.length === 0 ? (
          <EmptyState title="No vendors found" description="Vendors are automatically registered during CSV processing or can be added manually." />
        ) : (
          <>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Vendor ID</TableCell>
                    <TableCell>Vendor Name</TableCell>
                    <TableCell>BIN ID</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell>TIN</TableCell>
                    <TableCell>Mobile</TableCell>
                    <TableCell>Bank / Account</TableCell>
                    <TableCell align="right">Transactions</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {vendors.map((v) => (
                    <TableRow key={v.id} hover>
                      <TableCell sx={{ fontWeight: 600 }}>{v.vendor_code}</TableCell>
                      <TableCell>
                        <Typography
                          variant="body2"
                          fontWeight={600}
                          color="primary.main"
                          sx={{ cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                          onClick={() => navigate(`/vendors/${v.id}`)}
                        >
                          {v.vendor_name}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{v.bin_id || '-'}</TableCell>
                      <TableCell>
                        <StatusChip status={v.status} />
                      </TableCell>
                      <TableCell>{v.tax_id || '-'}</TableCell>
                      <TableCell>{v.phone || '-'}</TableCell>
                      <TableCell>
                        {v.bank_name ? (
                          <Box>
                            <Typography variant="body2">{v.bank_name}</Typography>
                            <Typography variant="caption" color="text.secondary">
                              {v.account_number || '-'}
                            </Typography>
                          </Box>
                        ) : (
                          '-'
                        )}
                      </TableCell>
                      <TableCell align="right">{v.transaction_count}</TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        <Button
                          size="small"
                          startIcon={<VisibilityOutlined />}
                          onClick={() => navigate(`/vendors/${v.id}`)}
                          sx={{ mr: 0.5 }}
                        >
                          Transactions
                        </Button>
                        {(hasPermission('S3_TDS.add_s3tdscertificate') || hasPermission('certificates.add_issuedcertificate')) && (
                          <Button
                            size="small"
                            variant="contained"
                            startIcon={<VerifiedOutlined />}
                            onClick={() => setCertVendor(v)}
                            sx={{ mr: 0.5 }}
                          >
                            Certificates
                          </Button>
                        )}
                        {hasPermission('vendors.change_vendor') && (
                          <Button size="small" startIcon={<EditOutlined />} onClick={() => openEdit(v)} sx={{ mr: 0.5 }}>
                            Edit
                          </Button>
                        )}
                        {hasPermission('vendors.delete_vendor') && (
                          <Button size="small" color="error" startIcon={<DeleteOutline />} onClick={() => setDeletingVendor(v)}>
                            Delete
                          </Button>
                        )}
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

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editingVendor ? 'Edit Vendor' : 'Add Vendor'}</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Vendor ID (uses Account No. if blank)"
                fullWidth
                value={form.vendor_code}
                onChange={(e) => setForm({ ...form, vendor_code: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                select
                label="Status"
                fullWidth
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <MenuItem value="active">Active</MenuItem>
                <MenuItem value="inactive">Inactive</MenuItem>
                <MenuItem value="suspended">Suspended</MenuItem>
              </TextField>
            </Grid>
            <Grid item xs={12}>
              <TextField
                label="Vendor Name"
                fullWidth
                required
                value={form.vendor_name}
                onChange={(e) => setForm({ ...form, vendor_name: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Email"
                fullWidth
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Mobile"
                fullWidth
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="TIN"
                fullWidth
                value={form.tax_id}
                onChange={(e) => setForm({ ...form, tax_id: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="BIN"
                fullWidth
                value={form.bin_id}
                onChange={(e) => setForm({ ...form, bin_id: e.target.value })}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                label="Address"
                fullWidth
                multiline
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </Grid>
            <Grid item xs={12}>
              <Divider sx={{ my: 0.5 }} />
              <Typography variant="subtitle2" sx={{ mt: 1 }}>
                Bank Account Details
              </Typography>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Account Name"
                fullWidth
                value={form.account_name}
                onChange={(e) => setForm({ ...form, account_name: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Account Number"
                fullWidth
                value={form.account_number}
                onChange={(e) => setForm({ ...form, account_number: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Bank Name"
                fullWidth
                value={form.bank_name}
                onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Branch Name"
                fullWidth
                value={form.branch_name}
                onChange={(e) => setForm({ ...form, branch_name: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Routing Number"
                fullWidth
                value={form.routing_number}
                onChange={(e) => setForm({ ...form, routing_number: e.target.value })}
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialogOpen(false)} color="inherit">
            Cancel
          </Button>
          <Button onClick={handleSave} variant="contained" disabled={saving}>
            {saving ? 'Saving...' : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>

      <CreateCertificateDialog
        open={Boolean(certVendor)}
        onClose={() => setCertVendor(null)}
        preselectedVendor={certVendor}
      />

      <ConfirmDialog
        open={Boolean(deletingVendor)}
        title="Delete Vendor"
        message={`Are you sure you want to delete '${deletingVendor?.vendor_name}'? Vendors with existing transactions or certificates cannot be deleted.`}
        confirmLabel="Delete"
        confirmColor="error"
        loading={deleting}
        onConfirm={handleDelete}
        onClose={() => setDeletingVendor(null)}
      />

      <Dialog open={uploadOpen} onClose={uploading ? undefined : () => setUploadOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: 600 }}>Upload Vendor Transactions CSV</DialogTitle>
        <DialogContent>
          {uploadError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {uploadError}
            </Alert>
          )}
          <Grid container spacing={2} sx={{ mb: 2, mt: 0.25 }}>
            <Grid item xs={12} sm={6}>
              <TextField
                select
                label="Month"
                fullWidth
                size="small"
                value={uploadMonth}
                onChange={(e) => setUploadMonth(Number(e.target.value))}
              >
                {MONTH_NAMES.map((m, idx) => (
                  <MenuItem key={m} value={idx + 1}>
                    {m}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Year"
                type="number"
                fullWidth
                size="small"
                value={uploadYear}
                onChange={(e) => setUploadYear(e.target.value)}
                inputProps={{ min: 2000, max: 2100 }}
              />
            </Grid>
          </Grid>
          <Box
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (e.dataTransfer.files?.[0]) handleCsvSelect(e.dataTransfer.files[0]);
            }}
            onClick={() => fileInputRef.current?.click()}
            sx={{
              border: '2px dashed',
              borderColor: dragActive ? 'secondary.main' : '#CBD5E1',
              backgroundColor: dragActive ? '#F0F9FF' : '#F8FAFC',
              borderRadius: 2,
              p: 4,
              textAlign: 'center',
              cursor: 'pointer',
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              hidden
              onChange={(e) => handleCsvSelect(e.target.files?.[0])}
            />
            <CloudUploadOutlined sx={{ fontSize: 40, color: 'primary.main', mb: 1 }} />
            <Typography variant="subtitle1" fontWeight={600}>
              Drag & drop your CSV file here
            </Typography>
            <Typography variant="body2" color="text.secondary">
              or click to browse (.csv)
            </Typography>
          </Box>

          {csvFile && (
            <Box
              sx={{
                mt: 2,
                p: 1.5,
                border: '1px solid #E2E8F0',
                borderRadius: 2,
                display: 'flex',
                alignItems: 'center',
                gap: 1.5,
              }}
            >
              <InsertDriveFileOutlined color="primary" />
              <Box>
                <Typography variant="subtitle2">{csvFile.name}</Typography>
                <Typography variant="caption" color="text.secondary">
                  {formatBytes(csvFile.size)}
                </Typography>
              </Box>
            </Box>
          )}

          {uploading && (
            <Box sx={{ mt: 2 }}>
              <LinearProgress variant="determinate" value={uploadProgress} />
              <Typography variant="caption" color="text.secondary">
                Uploading & processing: {uploadProgress}%
              </Typography>
            </Box>
          )}

          {validationErrors.length > 0 && (
            <Box sx={{ mt: 2, maxHeight: 200, overflowY: 'auto' }}>
              <Typography variant="subtitle2" color="error.main" sx={{ mb: 1 }}>
                Validation Errors (showing up to 50):
              </Typography>
              {validationErrors.map((err) => (
                <Typography key={err.id} variant="caption" sx={{ display: 'block', mb: 0.5 }}>
                  Row {err.row_number} [{err.column_name}]: {err.error_message}
                </Typography>
              ))}
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setUploadOpen(false)} disabled={uploading} color="inherit">
            Cancel
          </Button>
          <Button variant="contained" onClick={handleCsvUpload} disabled={uploading || !csvFile}>
            {uploading ? 'Importing...' : 'Upload & Import'}
          </Button>
        </DialogActions>
      </Dialog>

      <ExcelImportDialog
        open={excelOpen}
        onClose={() => setExcelOpen(false)}
        onImported={fetchVendors}
      />

      <Dialog
        open={vendorUploadOpen}
        onClose={() => !vendorUploading && setVendorUploadOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Upload Vendor Master (.xlsx / .csv)</DialogTitle>
        <DialogContent>
          {vendorUploadError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {vendorUploadError}
            </Alert>
          )}
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Upload an Excel (.xlsx) or CSV (.csv) file containing vendor details (Vendor Name,
            Address, TIN, BIN, Mobile, Account Number, Bank Name, Branch Name, Routing Number,
            Account Name). Account Number will automatically be used as the Vendor ID.
          </Typography>
          <Box
            onClick={() => vendorFileInputRef.current?.click()}
            sx={{
              border: '2px dashed #CBD5E1',
              backgroundColor: '#F8FAFC',
              borderRadius: 2,
              p: 3.5,
              textAlign: 'center',
              cursor: 'pointer',
            }}
          >
            <input
              ref={vendorFileInputRef}
              type="file"
              accept=".xlsx,.csv"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setVendorUploadFile(file);
                  setVendorUploadError('');
                }
              }}
            />
            <UploadFileOutlined sx={{ fontSize: 36, color: 'primary.main', mb: 1 }} />
            <Typography variant="subtitle2" fontWeight={600}>
              {vendorUploadFile ? vendorUploadFile.name : 'Click to select .xlsx or .csv file'}
            </Typography>
            {vendorUploadFile && (
              <Typography variant="caption" color="text.secondary">
                {formatBytes(vendorUploadFile.size)}
              </Typography>
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button
            onClick={() => setVendorUploadOpen(false)}
            disabled={vendorUploading}
            color="inherit"
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleVendorMasterUpload}
            disabled={vendorUploading || !vendorUploadFile}
          >
            {vendorUploading ? 'Uploading...' : 'Import Vendors'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
