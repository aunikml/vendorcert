import React, { useEffect, useState, useCallback } from 'react';
import {
  Box,
  Card,
  CardContent,
  Grid,
  Typography,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Checkbox,
  FormControlLabel,
  Chip,
  Alert,
  CircularProgress,
  Divider,
} from '@mui/material';
import { AddOutlined, EditOutlined } from '@mui/icons-material';
import apiClient, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';

export default function RolePermissionPage() {
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRole, setEditingRole] = useState(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPermIds, setSelectedPermIds] = useState([]);
  const [saving, setSaving] = useState(false);

  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [rolesRes, permsRes] = await Promise.all([
        apiClient.get('/roles/'),
        apiClient.get('/permissions/'),
      ]);
      setRoles(rolesRes.data.results || rolesRes.data || []);
      setPermissions(permsRes.data || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load roles and permissions.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const openCreate = () => {
    setEditingRole(null);
    setName('');
    setDescription('');
    setSelectedPermIds([]);
    setDialogOpen(true);
  };

  const openEdit = (role) => {
    setEditingRole(role);
    setName(role.name);
    setDescription(role.description || '');
    setSelectedPermIds((role.permissions || []).map((p) => p.id));
    setDialogOpen(true);
  };

  const togglePerm = (id) => {
    setSelectedPermIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        permission_ids: selectedPermIds,
      };
      if (editingRole) {
        await apiClient.patch(`/roles/${editingRole.id}/`, payload);
        notify('Role updated successfully.', 'success');
      } else {
        await apiClient.post('/roles/', payload);
        notify('Role created successfully.', 'success');
      }
      setDialogOpen(false);
      fetchData();
    } catch (err) {
      notify(extractApiError(err, 'Failed to save role.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const groupedPermissions = permissions.reduce((acc, p) => {
    if (!acc[p.app_label]) acc[p.app_label] = [];
    acc[p.app_label].push(p);
    return acc;
  }, {});

  return (
    <Box>
      <PageHeader
        title="Roles & Permissions"
        subtitle="Configure Django group-backed RBAC roles and granular permissions"
        actions={
          hasPermission('accounts.add_role') && (
            <Button variant="contained" startIcon={<AddOutlined />} onClick={openCreate}>
              Create Role
            </Button>
          )
        }
      />

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {loading ? (
        <Box sx={{ p: 4, textAlign: 'center' }}>
          <CircularProgress />
        </Box>
      ) : (
        <Grid container spacing={2.5}>
          {roles.map((role) => (
            <Grid item xs={12} md={6} key={role.id}>
              <Card sx={{ height: '100%' }}>
                <CardContent>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1 }}>
                    <Box>
                      <Typography variant="h6">{role.name}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        {role.user_count} assigned user(s) • {(role.permissions || []).length} permission(s)
                      </Typography>
                    </Box>
                    {hasPermission('accounts.change_role') && (
                      <Button size="small" startIcon={<EditOutlined />} onClick={() => openEdit(role)}>
                        Edit
                      </Button>
                    )}
                  </Box>
                  <Typography variant="body2" sx={{ mb: 2 }}>
                    {role.description || 'No description provided.'}
                  </Typography>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                    {(role.permissions || []).slice(0, 8).map((p) => (
                      <Chip key={p.id} label={p.full_codename} size="small" variant="outlined" />
                    ))}
                    {(role.permissions || []).length > 8 && (
                      <Chip label={`+${role.permissions.length - 8} more`} size="small" />
                    )}
                  </Box>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editingRole ? `Edit Role — ${editingRole.name}` : 'Create Role'}</DialogTitle>
        <DialogContent>
          <TextField
            label="Role Name"
            fullWidth
            required
            margin="normal"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <TextField
            label="Description"
            fullWidth
            multiline
            rows={2}
            margin="normal"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Divider sx={{ my: 2 }} />
          <Typography variant="subtitle2" sx={{ mb: 1.5 }}>
            Assigned Permissions
          </Typography>
          <Grid container spacing={2}>
            {Object.entries(groupedPermissions).map(([appLabel, perms]) => (
              <Grid item xs={12} sm={6} key={appLabel}>
                <Typography variant="caption" sx={{ fontWeight: 700, textTransform: 'uppercase', color: 'primary.main' }}>
                  {appLabel}
                </Typography>
                <Box sx={{ display: 'flex', flexDirection: 'column' }}>
                  {perms.map((p) => (
                    <FormControlLabel
                      key={p.id}
                      control={
                        <Checkbox
                          size="small"
                          checked={selectedPermIds.includes(p.id)}
                          onChange={() => togglePerm(p.id)}
                        />
                      }
                      label={<Typography variant="body2">{p.name}</Typography>}
                    />
                  ))}
                </Box>
              </Grid>
            ))}
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setDialogOpen(false)} color="inherit">
            Cancel
          </Button>
          <Button onClick={handleSave} variant="contained" disabled={saving}>
            {saving ? 'Saving...' : 'Save Role'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
