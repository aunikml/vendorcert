import React from 'react';
import { Chip } from '@mui/material';

const STATUS_STYLES = {
  Draft: { color: '#455560', bg: '#F3F4F6' },
  Uploaded: { color: '#0369A1', bg: '#E3F7FE' },
  Validating: { color: '#6D68AF', bg: '#EEEDF7' },
  'Validation Failed': { color: '#C62828', bg: '#FEE2E2' },
  'Ready for Review': { color: '#9A6700', bg: '#FFF6DB' },
  Approved: { color: '#4A7C10', bg: '#EEF7DF' },
  Processing: { color: '#0369A1', bg: '#E3F7FE' },
  Completed: { color: '#4A7C10', bg: '#EEF7DF' },
  Rejected: { color: '#C62828', bg: '#FEE2E2' },
  active: { color: '#4A7C10', bg: '#EEF7DF' },
  inactive: { color: '#455560', bg: '#F3F4F6' },
  suspended: { color: '#C62828', bg: '#FEE2E2' },
};

export default function StatusChip({ status, size = 'small' }) {
  const style = STATUS_STYLES[status] || { color: '#334155', bg: '#E2E8F0' };
  return (
    <Chip
      label={status}
      size={size}
      sx={{
        color: style.color,
        backgroundColor: style.bg,
        fontWeight: 600,
        fontSize: '0.75rem',
        borderRadius: '6px',
      }}
    />
  );
}
