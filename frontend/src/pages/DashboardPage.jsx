import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Grid,
  Card,
  CardContent,
  Typography,
  Box,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Skeleton,
  Alert,
  Button,
  List,
  ListItem,
  ListItemText,
  Divider,
} from '@mui/material';
import {
  StorefrontOutlined,
  VerifiedOutlined,
  FolderCopyOutlined,
  PendingActionsOutlined,
  CheckCircleOutline,
} from '@mui/icons-material';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import apiClient, { extractApiError } from '../api/client';
import PageHeader from '../components/PageHeader';
import StatusChip from '../components/StatusChip';
import EmptyState from '../components/EmptyState';
import { getMonthName } from '../utils/format';

const PIE_COLORS = ['#FF5100', '#455560', '#8DC63F', '#FDB913', '#6D68AF', '#44C8F5', '#CA489A'];

function MetricCard({ title, value, icon: Icon, subtitle }) {
  return (
    <Card>
      <CardContent>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <Box>
            <Typography variant="body2" fontWeight={500}>
              {title}
            </Typography>
            <Typography variant="h4" sx={{ mt: 1, fontVariantNumeric: 'tabular-nums' }}>
              {value ?? 0}
            </Typography>
            {subtitle && (
              <Typography variant="caption" color="text.secondary">
                {subtitle}
              </Typography>
            )}
          </Box>
          <Box
            sx={{
              p: 1,
              borderRadius: '8px',
              backgroundColor: '#F1F5F9',
              color: 'primary.main',
              display: 'flex',
            }}
          >
            <Icon fontSize="small" />
          </Box>
        </Box>
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;
    apiClient
      .get('/dashboard/summary/')
      .then((res) => {
        if (mounted) setData(res.data);
      })
      .catch((err) => {
        if (mounted) setError(extractApiError(err, 'Failed to load dashboard summary.'));
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <Box>
        <PageHeader title="Dashboard" subtitle="Monthly certificate processing overview" />
        <Grid container spacing={2.5}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Grid item xs={12} sm={6} md={2.4} key={n}>
              <Skeleton variant="rounded" height={116} />
            </Grid>
          ))}
        </Grid>
      </Box>
    );
  }

  if (error) {
    return (
      <Box>
        <PageHeader title="Dashboard" />
        <Alert severity="error">{error}</Alert>
      </Box>
    );
  }

  const m = data?.metrics || {};

  return (
    <Box>
      <PageHeader
        title="Dashboard"
        subtitle="Live operational metrics for vendors and certificates"
        actions={
          <>
            <Button variant="outlined" onClick={() => navigate('/vendors')}>
              Vendor Directory
            </Button>
            <Button variant="contained" onClick={() => navigate('/certificates')}>
              Certificates
            </Button>
          </>
        }
      />

      <Grid container spacing={2.5} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <MetricCard title="Total Vendors" value={m.total_vendors} icon={StorefrontOutlined} />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <MetricCard title="Total Transactions" value={m.total_transactions} icon={FolderCopyOutlined} />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <MetricCard
            title="Vendor Certificates"
            value={m.total_certificates}
            icon={VerifiedOutlined}
          />
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <MetricCard
            title="Schedule 3 TDS"
            value={m.total_s3_tds_certificates}
            icon={CheckCircleOutline}
          />
        </Grid>
      </Grid>

      <Grid container spacing={2.5} sx={{ mb: 3 }}>
        <Grid item xs={12} md={7}>
          <Card sx={{ height: 340 }}>
            <CardContent sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Monthly Batch Activity
              </Typography>
              {data?.monthly_activity?.length ? (
                <Box sx={{ flexGrow: 1, minHeight: 0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.monthly_activity}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E8E8E8" />
                      <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                      <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                      <Tooltip />
                      <Bar dataKey="batches" name="Batches" fill="#FF5100" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </Box>
              ) : (
                <EmptyState title="No monthly activity yet" description="Create and upload a batch to see monthly trends." />
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={5}>
          <Card sx={{ height: 340 }}>
            <CardContent sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Batch Status Distribution
              </Typography>
              {data?.status_distribution?.length ? (
                <Box sx={{ flexGrow: 1, minHeight: 0 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.status_distribution}
                        dataKey="count"
                        nameKey="status"
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={90}
                        paddingAngle={2}
                      >
                        {data.status_distribution.map((entry, idx) => (
                          <Cell key={entry.status} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </Box>
              ) : (
                <EmptyState title="No batch statuses" description="Status distribution will appear once batches exist." />
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Grid container spacing={2.5}>
        <Grid item xs={12} md={7}>
          <Card>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Recent Monthly Batches
              </Typography>
              {data?.recent_uploads?.length ? (
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Reference</TableCell>
                        <TableCell>Period</TableCell>
                        <TableCell>Status</TableCell>
                        <TableCell align="right">Transactions</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {data.recent_uploads.map((b) => (
                        <TableRow
                          key={b.id}
                          hover
                          sx={{ cursor: 'pointer' }}
                          onClick={() => navigate(`/batches/${b.id}/aggregations`)}
                        >
                          <TableCell sx={{ fontWeight: 600 }}>{b.batch_reference}</TableCell>
                          <TableCell>
                            {getMonthName(b.reporting_month)} {b.reporting_year}
                          </TableCell>
                          <TableCell>
                            <StatusChip status={b.status} />
                          </TableCell>
                          <TableCell align="right">{b.total_transactions}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : (
                <EmptyState title="No recent uploads" description="Uploaded batches will appear here." />
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={5}>
          <Card>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 1 }}>
                Recent Activity
              </Typography>
              {data?.recent_activities?.length ? (
                <List dense disablePadding>
                  {data.recent_activities.map((act, idx) => (
                    <React.Fragment key={act.id}>
                      <ListItem disableGutters sx={{ py: 1 }}>
                        <ListItemText
                          primary={act.description}
                          secondary={`${act.username || 'system'} • ${new Date(act.timestamp).toLocaleString()}`}
                          primaryTypographyProps={{ variant: 'body2', color: 'text.primary', fontWeight: 500 }}
                          secondaryTypographyProps={{ variant: 'caption' }}
                        />
                      </ListItem>
                      {idx < data.recent_activities.length - 1 && <Divider />}
                    </React.Fragment>
                  ))}
                </List>
              ) : (
                <EmptyState title="No recent activity" description="Audit events will appear here." />
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}
