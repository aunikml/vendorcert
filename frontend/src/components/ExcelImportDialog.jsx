import React, { useState, useRef } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Box,
  Typography,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Checkbox,
  TextField,
  MenuItem,
  Alert,
  LinearProgress,
  Chip,
} from '@mui/material';
import { CloudUploadOutlined, TableChartOutlined } from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import { useNotification } from '../context/NotificationContext';
import { MONTH_NAMES, formatBytes } from '../utils/format';

export default function ExcelImportDialog({ open, onClose, onImported }) {
  const now = new Date();
  const fileInputRef = useRef(null);

  const [xlsxFile, setXlsxFile] = useState(null);
  const [inspecting, setInspecting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [mappings, setMappings] = useState([]);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');

  const { notify } = useNotification();

  const resetState = () => {
    setXlsxFile(null);
    setMappings([]);
    setResults(null);
    setError('');
    setProgress(0);
  };

  const handleClose = () => {
    if (inspecting || importing) return;
    resetState();
    onClose();
  };

  const handleFileSelect = async (chosen) => {
    if (!chosen) return;
    if (!chosen.name.toLowerCase().endsWith('.xlsx')) {
      setError('Please select a valid .xlsx Excel workbook.');
      return;
    }
    setError('');
    setResults(null);
    setXlsxFile(chosen);
    setInspecting(true);

    const fd = new FormData();
    fd.append('file', chosen);
    try {
      const res = await apiClient.post('/vendors/inspect-xlsx/', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const initial = (res.data.sheets || []).map((s) => ({
        sheet_name: s.sheet_name,
        row_count: s.row_count,
        reporting_month: s.guessed_month || now.getMonth() + 1,
        reporting_year: s.guessed_year || now.getFullYear(),
        selected: s.selected,
      }));
      setMappings(initial);
    } catch (err) {
      setError(extractApiError(err, 'Failed to inspect Excel workbook.'));
      setMappings([]);
    } finally {
      setInspecting(false);
    }
  };

  const updateRow = (idx, field, value) => {
    setMappings((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const handleImport = async () => {
    if (!xlsxFile) return;
    const selectedCount = mappings.filter((m) => m.selected).length;
    if (selectedCount === 0) {
      setError('Please select at least one sheet to import.');
      return;
    }

    setError('');
    setImporting(true);
    setProgress(0);

    const fd = new FormData();
    fd.append('file', xlsxFile);
    fd.append('mappings', JSON.stringify(mappings));

    try {
      const res = await apiClient.post('/vendors/import-xlsx/', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (evt) => {
          if (evt.total) setProgress(Math.round((evt.loaded * 100) / evt.total));
        },
      });
      setResults(res.data);
      notify(`Imported ${res.data.total_transactions} transactions from Excel.`, 'success');
      if (onImported) onImported();
    } catch (err) {
      setError(extractApiError(err, 'Excel import failed.'));
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontWeight: 700 }}>Upload Multi-Sheet Excel (.xlsx)</DialogTitle>
      <DialogContent>
        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        <Box
          onClick={() => !inspecting && !importing && fileInputRef.current?.click()}
          sx={{
            border: '2px dashed #CBD5E1',
            backgroundColor: '#F8F8F8',
            borderRadius: 2,
            p: 3,
            textAlign: 'center',
            cursor: 'pointer',
            mb: 2.5,
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx"
            hidden
            onChange={(e) => handleFileSelect(e.target.files?.[0])}
          />
          <TableChartOutlined sx={{ fontSize: 36, color: 'primary.main', mb: 0.5 }} />
          <Typography variant="subtitle1" fontWeight={600}>
            {xlsxFile ? `${xlsxFile.name} (${formatBytes(xlsxFile.size)})` : 'Click to select your .xlsx workbook'}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            Each monthly sheet will be extracted so you can map Month & Year before saving.
          </Typography>
        </Box>

        {inspecting && <LinearProgress sx={{ mb: 2 }} />}
        {importing && (
          <Box sx={{ mb: 2 }}>
            <LinearProgress variant={progress ? 'determinate' : 'indeterminate'} value={progress} />
            <Typography variant="caption" color="text.secondary">
              Importing selected sheets...
            </Typography>
          </Box>
        )}

        {mappings.length > 0 && !results && (
          <TableContainer sx={{ maxHeight: 340, border: '1px solid #E8E8E8', borderRadius: 1 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox">Import</TableCell>
                  <TableCell>Sheet Name</TableCell>
                  <TableCell align="right">Rows</TableCell>
                  <TableCell>Month</TableCell>
                  <TableCell>Year</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {mappings.map((row, idx) => (
                  <TableRow key={row.sheet_name} hover>
                    <TableCell padding="checkbox">
                      <Checkbox
                        checked={row.selected}
                        onChange={(e) => updateRow(idx, 'selected', e.target.checked)}
                      />
                    </TableCell>
                    <TableCell sx={{ fontWeight: 600 }}>{row.sheet_name}</TableCell>
                    <TableCell align="right">{row.row_count}</TableCell>
                    <TableCell>
                      <TextField
                        select
                        size="small"
                        disabled={!row.selected}
                        value={row.reporting_month}
                        onChange={(e) => updateRow(idx, 'reporting_month', Number(e.target.value))}
                        sx={{ minWidth: 140 }}
                      >
                        {MONTH_NAMES.map((m, mIdx) => (
                          <MenuItem key={m} value={mIdx + 1}>
                            {m}
                          </MenuItem>
                        ))}
                      </TextField>
                    </TableCell>
                    <TableCell>
                      <TextField
                        type="number"
                        size="small"
                        disabled={!row.selected}
                        value={row.reporting_year}
                        onChange={(e) => updateRow(idx, 'reporting_year', Number(e.target.value))}
                        inputProps={{ min: 2000, max: 2100 }}
                        sx={{ width: 95 }}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}

        {results && (
          <Box sx={{ mt: 1 }}>
            <Alert severity="success" sx={{ mb: 2 }}>
              Imported <b>{results.total_transactions}</b> total transactions across selected sheets.
            </Alert>
            <TableContainer sx={{ maxHeight: 280, border: '1px solid #E8E8E8', borderRadius: 1 }}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Sheet Name</TableCell>
                    <TableCell>Period</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell align="right">Transactions</TableCell>
                    <TableCell>Details</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {(results.results || []).map((r) => (
                    <TableRow key={r.sheet_name}>
                      <TableCell sx={{ fontWeight: 600 }}>{r.sheet_name}</TableCell>
                      <TableCell>
                        {r.reporting_month ? `${MONTH_NAMES[r.reporting_month - 1]} ${r.reporting_year}` : '-'}
                      </TableCell>
                      <TableCell>
                        <Chip
                          size="small"
                          label={r.status}
                          color={r.status === 'imported' ? 'success' : 'error'}
                        />
                      </TableCell>
                      <TableCell align="right">{r.total_transactions ?? 0}</TableCell>
                      <TableCell>{r.error || `${r.total_vendors || 0} vendors`}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Box>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={handleClose} disabled={inspecting || importing} color="inherit">
          {results ? 'Close' : 'Cancel'}
        </Button>
        {!results && mappings.length > 0 && (
          <Button
            variant="contained"
            startIcon={<CloudUploadOutlined />}
            onClick={handleImport}
            disabled={inspecting || importing}
          >
            {importing ? 'Importing...' : 'Save & Import Selected Sheets'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
