// MUI theme mirroring tokens.css (white + brown), so MUI components match the design system.
// Hex values are duplicated from tokens.css on purpose: MUI computes hover/contrast colours
// from them and cannot read CSS variables at build time. Change both files together.
import { createTheme } from '@mui/material/styles';

const font = "'Archivo Variable', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export const muiTheme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#7a4a21', dark: '#563113', contrastText: '#ffffff' },
    success: { main: '#1f7a47' },
    error: { main: '#b23a30' },
    warning: { main: '#8a5a0f' },
    background: { default: '#ffffff', paper: '#ffffff' },
    text: { primary: '#24170f', secondary: '#6b5a4e' },
    divider: '#e6dfd9',
  },
  shape: { borderRadius: 6 },
  typography: {
    fontFamily: font,
    h1: { fontWeight: 650 },
    h2: { fontWeight: 650 },
    button: { textTransform: 'none', fontWeight: 600, letterSpacing: 0 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      // `busy` buttons (aria-disabled, still focusable): look unavailable without losing the focus ring
      styleOverrides: { root: { '&[aria-disabled="true"]': { opacity: 0.6, cursor: 'progress' } } },
    },
    MuiPaper: { defaultProps: { elevation: 0 }, styleOverrides: { root: { border: '1px solid #e6dfd9' } } },
    MuiTextField: { defaultProps: { size: 'small' } },
    MuiTableCell: {
      styleOverrides: {
        root: { borderBottomColor: '#e6dfd9' },
        head: { color: '#6b5a4e', fontWeight: 600, whiteSpace: 'nowrap', borderBottomColor: '#b9aa9d' },
      },
    },
  },
});
