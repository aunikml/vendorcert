import React, { useState } from 'react';
import { Outlet, useLocation, useNavigate, Link as RouterLink } from 'react-router-dom';
import {
  Box,
  Drawer,
  AppBar,
  Toolbar,
  Typography,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  IconButton,
  Avatar,
  Menu,
  MenuItem,
  Divider,
  Breadcrumbs,
  Link,
  Chip,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  DashboardOutlined,
  FolderCopyOutlined,
  AddCircleOutline,
  CloudUploadOutlined,
  StorefrontOutlined,
  PeopleOutline,
  AdminPanelSettingsOutlined,
  HistoryOutlined,
  SettingsOutlined,
  PersonOutline,
  LogoutOutlined,
  MenuOutlined,
  VerifiedUserOutlined,
} from '@mui/icons-material';
import { motion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';

const DRAWER_WIDTH = 260;

const NAV_ITEMS = [
  { label: 'Dashboard', path: '/', icon: DashboardOutlined, permission: 'vendors.view_vendor' },
  { label: 'Vendor Directory', path: '/vendors', icon: StorefrontOutlined, permission: 'vendors.view_vendor' },
  { label: 'Schedule 3 TDS', path: '/s3-tds', icon: VerifiedUserOutlined, permission: 'S3_TDS.view_s3tdscertificate' },
  { label: 'VDS Certificates (6.6)', path: '/vds-certificates', icon: VerifiedUserOutlined, permission: 'vds_certificate.view_vdscertificate' },
  { divider: true },
  { label: 'User Management', path: '/users', icon: PeopleOutline, permission: 'accounts.view_user' },
  { label: 'Roles & Permissions', path: '/roles', icon: AdminPanelSettingsOutlined, permission: 'accounts.view_role' },
  { label: 'Audit Logs', path: '/audit-logs', icon: HistoryOutlined, permission: 'audit.view_auditlog' },
  { label: 'System Settings', path: '/settings', icon: SettingsOutlined, permission: 'organizations.view_organization' },
];

const ROUTE_LABELS = {
  '': 'Dashboard',
  vendors: 'Vendor Directory',
  certificates: 'Certificates',
  's3-tds': 'Schedule 3 TDS',
  'vds-certificates': 'VDS Certificates (6.6)',
  template: 'Template Editor',
  users: 'User Management',
  roles: 'Roles & Permissions',
  'audit-logs': 'Audit Logs',
  profile: 'Profile & Account',
  settings: 'System Settings',
};

export default function MainLayout() {
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [mobileOpen, setMobileOpen] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);
  const { user, logout, hasPermission } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    if (item.divider) return true;
    return hasPermission(item.permission);
  });

  const pathSegments = location.pathname.split('/').filter(Boolean);

  const handleLogout = async () => {
    setAnchorEl(null);
    await logout();
    navigate('/login');
  };

  const drawerContent = (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', backgroundColor: '#455560', color: '#FFFFFF' }}>
      <Box sx={{ px: 2.5, py: 2.5, display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Box
          sx={{
            width: 36,
            height: 36,
            borderRadius: '8px',
            backgroundColor: '#FF5100',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FFFFFF',
          }}
        >
          <VerifiedUserOutlined fontSize="small" />
        </Box>
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, color: '#FFFFFF', lineHeight: 1.2 }}>
            FinCert
          </Typography>
          <Typography variant="caption" sx={{ color: '#ADAFB2' }}>
            Vendor Certificate System
          </Typography>
        </Box>
      </Box>
      <Divider sx={{ borderColor: 'rgba(173, 175, 178, 0.25)' }} />

      <List sx={{ px: 1.5, py: 2, flexGrow: 1 }}>
        {visibleNavItems.map((item, idx) => {
          if (item.divider) {
            return <Divider key={`div-${idx}`} sx={{ my: 1.5, borderColor: 'rgba(173, 175, 178, 0.25)' }} />;
          }
          const Icon = item.icon;
          const active =
            item.path === '/'
              ? location.pathname === '/'
              : location.pathname === item.path ||
                (item.path === '/batches' && location.pathname.startsWith('/batches/') && location.pathname !== '/batches/new');
          return (
            <ListItemButton
              key={item.path}
              onClick={() => {
                navigate(item.path);
                if (isMobile) setMobileOpen(false);
              }}
              sx={{
                borderRadius: '8px',
                mb: 0.5,
                py: 1,
                borderLeft: active ? '3px solid #FF5100' : '3px solid transparent',
                backgroundColor: active ? 'rgba(255, 81, 0, 0.18)' : 'transparent',
                color: active ? '#FFFFFF' : '#E8E8E8',
                '&:hover': {
                  backgroundColor: active ? 'rgba(255, 81, 0, 0.26)' : 'rgba(255,255,255,0.08)',
                },
              }}
            >
              <ListItemIcon sx={{ minWidth: 36, color: active ? '#FF5100' : '#ADAFB2' }}>
                <Icon fontSize="small" />
              </ListItemIcon>
              <ListItemText
                primary={item.label}
                primaryTypographyProps={{ fontSize: '0.875rem', fontWeight: active ? 700 : 500 }}
              />
            </ListItemButton>
          );
        })}
      </List>

      <Box sx={{ p: 2, borderTop: '1px solid rgba(173, 175, 178, 0.25)' }}>
        <Typography variant="caption" sx={{ color: '#ADAFB2', display: 'block' }}>
          Signed in as
        </Typography>
        <Typography variant="body2" sx={{ color: '#FFFFFF', fontWeight: 700 }} noWrap>
          {user?.full_name || user?.username}
        </Typography>
        <Chip
          label={user?.role_name || (user?.is_superuser ? 'Super Administrator' : 'User')}
          size="small"
          sx={{ mt: 0.75, backgroundColor: 'rgba(255,255,255,0.14)', color: '#FFFFFF', fontSize: '0.7rem' }}
        />
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', backgroundColor: 'background.default' }}>
      <Box component="nav" sx={{ width: { md: DRAWER_WIDTH }, flexShrink: { md: 0 } }}>
        <Drawer
          variant={isMobile ? 'temporary' : 'permanent'}
          open={isMobile ? mobileOpen : true}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{
            '& .MuiDrawer-paper': {
              width: DRAWER_WIDTH,
              boxSizing: 'border-box',
              borderRight: 'none',
            },
          }}
        >
          {drawerContent}
        </Drawer>
      </Box>

      <Box sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <AppBar
          position="sticky"
          color="inherit"
          elevation={0}
          sx={{ borderBottom: '1px solid #E2E8F0', backgroundColor: '#FFFFFF' }}
        >
          <Toolbar sx={{ justifyContent: 'space-between', minHeight: 64 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
              {isMobile && (
                <IconButton onClick={() => setMobileOpen(true)} edge="start">
                  <MenuOutlined />
                </IconButton>
              )}
              <Breadcrumbs aria-label="breadcrumb" sx={{ fontSize: '0.875rem' }}>
                <Link component={RouterLink} underline="hover" color="inherit" to="/">
                  Home
                </Link>
                {pathSegments.map((seg, idx) => {
                  const to = `/${pathSegments.slice(0, idx + 1).join('/')}`;
                  const label = ROUTE_LABELS[seg] || (Number.isNaN(Number(seg)) ? seg : `Batch #${seg}`);
                  const isLast = idx === pathSegments.length - 1;
                  return isLast ? (
                    <Typography key={to} color="text.primary" fontSize="0.875rem" fontWeight={600}>
                      {label}
                    </Typography>
                  ) : (
                    <Link key={to} component={RouterLink} underline="hover" color="inherit" to={to}>
                      {label}
                    </Link>
                  );
                })}
              </Breadcrumbs>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <IconButton onClick={(e) => setAnchorEl(e.currentTarget)} size="small">
                <Avatar sx={{ width: 34, height: 34, bgcolor: 'primary.main', fontSize: '0.875rem' }}>
                  {(user?.full_name || user?.username || 'U').charAt(0).toUpperCase()}
                </Avatar>
              </IconButton>
              <Menu
                anchorEl={anchorEl}
                open={Boolean(anchorEl)}
                onClose={() => setAnchorEl(null)}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
              >
                <Box sx={{ px: 2, py: 1 }}>
                  <Typography variant="subtitle2">{user?.full_name}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {user?.email}
                  </Typography>
                </Box>
                <Divider />
                <MenuItem
                  onClick={() => {
                    setAnchorEl(null);
                    navigate('/profile');
                  }}
                >
                  <ListItemIcon>
                    <PersonOutline fontSize="small" />
                  </ListItemIcon>
                  Profile & Account
                </MenuItem>
                <MenuItem onClick={handleLogout}>
                  <ListItemIcon>
                    <LogoutOutlined fontSize="small" />
                  </ListItemIcon>
                  Sign Out
                </MenuItem>
              </Menu>
            </Box>
          </Toolbar>
        </AppBar>

        <Box component="main" sx={{ flexGrow: 1, p: { xs: 2, sm: 3, md: 4 }, maxWidth: 1440, width: '100%', mx: 'auto' }}>
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
          >
            <Outlet />
          </motion.div>
        </Box>
      </Box>
    </Box>
  );
}
