import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider, CssBaseline } from '@mui/material';
import theme from './theme/theme';
import { AuthProvider } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import ProtectedRoute from './components/ProtectedRoute';
import MainLayout from './layouts/MainLayout';

import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import VendorDirectoryPage from './pages/VendorDirectoryPage';
import VendorDetailPage from './pages/VendorDetailPage';
import CertificatesPage from './pages/CertificatesPage';
import S3TdsCertificatesPage from './pages/S3TdsCertificatesPage';
import VdsCertificatesPage from './pages/VdsCertificatesPage';
import VdsTemplatePage from './pages/VdsTemplatePage';
import Schedule3TemplatePage from './pages/Schedule3TemplatePage';
import UserManagementPage from './pages/UserManagementPage';
import RolePermissionPage from './pages/RolePermissionPage';
import AuditLogsPage from './pages/AuditLogsPage';
import ProfileSettingsPage from './pages/ProfileSettingsPage';
import SystemSettingsPage from './pages/SystemSettingsPage';

export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <NotificationProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route
                element={
                  <ProtectedRoute>
                    <MainLayout />
                  </ProtectedRoute>
                }
              >
                <Route
                  path="/"
                  element={
                    <ProtectedRoute permission="vendors.view_vendor">
                      <DashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/vendors"
                  element={
                    <ProtectedRoute permission="vendors.view_vendor">
                      <VendorDirectoryPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/vendors/:id"
                  element={
                    <ProtectedRoute permission="vendors.view_vendor">
                      <VendorDetailPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/certificates"
                  element={
                    <ProtectedRoute permission="certificates.view_issuedcertificate">
                      <CertificatesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/s3-tds"
                  element={
                    <ProtectedRoute permission="S3_TDS.view_s3tdscertificate">
                      <S3TdsCertificatesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/vds-certificates"
                  element={
                    <ProtectedRoute permission="vds_certificate.view_vdscertificate">
                      <VdsCertificatesPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/vds-certificates/template"
                  element={
                    <ProtectedRoute permission="vds_certificate.view_vdstemplate">
                      <VdsTemplatePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/s3-tds/template"
                  element={
                    <ProtectedRoute permission="S3_TDS.view_schedule3template">
                      <Schedule3TemplatePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/users"
                  element={
                    <ProtectedRoute permission="accounts.view_user">
                      <UserManagementPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/roles"
                  element={
                    <ProtectedRoute permission="accounts.view_role">
                      <RolePermissionPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/audit-logs"
                  element={
                    <ProtectedRoute permission="audit.view_auditlog">
                      <AuditLogsPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/profile" element={<ProfileSettingsPage />} />
                <Route
                  path="/settings"
                  element={
                    <ProtectedRoute permission="organizations.view_organization">
                      <SystemSettingsPage />
                    </ProtectedRoute>
                  }
                />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </NotificationProvider>
    </ThemeProvider>
  );
}
