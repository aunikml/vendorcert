import { createTheme } from '@mui/material/styles';

export const BRAC_IED_COLORS = {
  orange: '#FF5100',
  orangeHover: '#E04800',
  coolGray7: '#ADAFB2',
  pantone432: '#455560',
  pantone432Dark: '#36434C',
  pink: '#CA489A',
  green: '#8DC63F',
  yellow: '#FDB913',
  purple: '#6D68AF',
  blue: '#44C8F5',
  pageBg: '#F8F8F8',
  border: '#E8E8E8',
  mutedText: '#777777',
};

const theme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: BRAC_IED_COLORS.orange,
      light: '#FF7433',
      dark: BRAC_IED_COLORS.orangeHover,
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: BRAC_IED_COLORS.pantone432,
      light: '#647784',
      dark: BRAC_IED_COLORS.pantone432Dark,
      contrastText: '#FFFFFF',
    },
    background: {
      default: BRAC_IED_COLORS.pageBg,
      paper: '#FFFFFF',
    },
    text: {
      primary: BRAC_IED_COLORS.pantone432,
      secondary: BRAC_IED_COLORS.mutedText,
    },
    divider: BRAC_IED_COLORS.border,
    success: {
      main: BRAC_IED_COLORS.green,
      light: '#EEF7DF',
    },
    warning: {
      main: BRAC_IED_COLORS.yellow,
      light: '#FFF6DB',
    },
    error: {
      main: '#C62828',
      light: '#FEE2E2',
    },
    info: {
      main: BRAC_IED_COLORS.blue,
      light: '#E3F7FE',
    },
  },
  typography: {
    fontFamily: '"Quicksand", "Kohinoor Bangla", "SutonnyMJ", "Noto Sans Bengali", sans-serif',
    fontWeightLight: 300,
    fontWeightRegular: 400,
    fontWeightMedium: 500,
    fontWeightBold: 700,
    h4: {
      fontWeight: 700,
      letterSpacing: '-0.02em',
      fontSize: '1.5rem',
      color: BRAC_IED_COLORS.pantone432,
    },
    h5: {
      fontWeight: 700,
      letterSpacing: '-0.01em',
      fontSize: '1.25rem',
      color: BRAC_IED_COLORS.pantone432,
    },
    h6: {
      fontWeight: 700,
      fontSize: '1rem',
      color: BRAC_IED_COLORS.pantone432,
    },
    subtitle1: {
      fontWeight: 500,
    },
    subtitle2: {
      fontWeight: 500,
      color: BRAC_IED_COLORS.pantone432,
    },
    body1: {
      fontWeight: 400,
    },
    body2: {
      fontWeight: 400,
      color: BRAC_IED_COLORS.mutedText,
    },
    button: {
      fontWeight: 500,
    },
  },
  shape: {
    borderRadius: 8,
  },
  components: {
    MuiCard: {
      defaultProps: {
        elevation: 0,
      },
      styleOverrides: {
        root: {
          border: `1px solid ${BRAC_IED_COLORS.border}`,
          borderRadius: 10,
        },
      },
    },
    MuiPaper: {
      defaultProps: {
        elevation: 0,
      },
      styleOverrides: {
        outlined: {
          borderColor: BRAC_IED_COLORS.border,
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 500,
          borderRadius: 8,
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 500,
          '&.Mui-selected': {
            color: BRAC_IED_COLORS.orange,
            fontWeight: 700,
          },
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        indicator: {
          backgroundColor: BRAC_IED_COLORS.orange,
        },
      },
    },
    MuiTableHead: {
      styleOverrides: {
        root: {
          '& .MuiTableCell-head': {
            backgroundColor: '#F3F4F6',
            color: BRAC_IED_COLORS.pantone432,
            fontWeight: 700,
            fontSize: '0.75rem',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            borderBottom: `1px solid ${BRAC_IED_COLORS.border}`,
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          borderBottom: `1px solid ${BRAC_IED_COLORS.border}`,
          fontVariantNumeric: 'tabular-nums',
        },
      },
    },
  },
});

export default theme;
