import React, { useState } from 'react';
import { Box, Card, CardContent, Grid, TextField, Button, Typography, Divider, Alert } from '@mui/material';
import apiClient, { extractApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useNotification } from '../context/NotificationContext';
import PageHeader from '../components/PageHeader';

export default function ProfileSettingsPage() {
  const { user, refreshUser } = useAuth();
  const { notify } = useNotification();

  const [fullName, setFullName] = useState(user?.full_name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [pwError, setPwError] = useState('');

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiClient.patch('/auth/me/', { full_name: fullName.trim(), email: email.trim() });
      await refreshUser();
      notify('Profile updated successfully.', 'success');
    } catch (err) {
      notify(extractApiError(err, 'Failed to update profile.'), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPwError('');
    setSavingPassword(true);
    try {
      await apiClient.post('/auth/change-password/', {
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      notify('Password changed successfully.', 'success');
    } catch (err) {
      setPwError(extractApiError(err, 'Failed to change password.'));
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <Box>
      <PageHeader title="Profile & Account Settings" subtitle="Manage your personal information and password" />

      <Grid container spacing={3}>
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Account Details
              </Typography>
              <Box component="form" onSubmit={handleProfileSave}>
                <TextField label="Username" fullWidth margin="normal" value={user?.username || ''} disabled />
                <TextField
                  label="Role"
                  fullWidth
                  margin="normal"
                  value={user?.role_name || (user?.is_superuser ? 'Super Administrator' : 'User')}
                  disabled
                />
                <TextField
                  label="Full Name"
                  fullWidth
                  required
                  margin="normal"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
                <TextField
                  label="Email"
                  type="email"
                  fullWidth
                  required
                  margin="normal"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Button type="submit" variant="contained" sx={{ mt: 2 }} disabled={savingProfile}>
                  {savingProfile ? 'Saving...' : 'Save Profile'}
                </Button>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 1 }}>
                Change Password
              </Typography>
              <Typography variant="body2" sx={{ mb: 2 }}>
                Use a strong password of at least 8 characters.
              </Typography>
              <Divider sx={{ mb: 2 }} />
              {pwError && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {pwError}
                </Alert>
              )}
              <Box component="form" onSubmit={handlePasswordChange}>
                <TextField
                  label="Current Password"
                  type="password"
                  fullWidth
                  required
                  margin="normal"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
                <TextField
                  label="New Password"
                  type="password"
                  fullWidth
                  required
                  margin="normal"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
                <Button type="submit" variant="contained" sx={{ mt: 2 }} disabled={savingPassword}>
                  {savingPassword ? 'Updating...' : 'Update Password'}
                </Button>
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}
