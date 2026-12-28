import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import theme from '../theme/theme';
import StatusChip from '../components/StatusChip';
import EmptyState from '../components/EmptyState';
import { formatCurrency, formatBytes, getMonthName } from '../utils/format';

describe('Utility formatters', () => {
  it('formats currency with 2 decimal places and thousands separators', () => {
    expect(formatCurrency('1234567.5')).toBe('1,234,567.50');
    expect(formatCurrency(null)).toBe('0.00');
  });

  it('formats byte sizes cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1 KB');
  });

  it('resolves month names', () => {
    expect(getMonthName(1)).toBe('January');
    expect(getMonthName(12)).toBe('December');
  });
});

describe('UI Components', () => {
  it('renders StatusChip with label', () => {
    render(
      <ThemeProvider theme={theme}>
        <StatusChip status="Ready for Review" />
      </ThemeProvider>
    );
    expect(screen.getByText('Ready for Review')).toBeInTheDocument();
  });

  it('renders EmptyState with action button', () => {
    const onAction = vi.fn();
    render(
      <ThemeProvider theme={theme}>
        <MemoryRouter>
          <EmptyState
            title="No batches"
            description="Create your first batch."
            actionLabel="Create Batch"
            onAction={onAction}
          />
        </MemoryRouter>
      </ThemeProvider>
    );
    expect(screen.getByText('No batches')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create Batch' })).toBeInTheDocument();
  });
});
