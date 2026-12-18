// MUI theme mirroring tokens.css (white + brown), so MUI components match the design system.
// Hex values are duplicated from tokens.css on purpose: MUI computes hover/contrast colours
// from them and cannot read CSS variables at build time. Change both files together.
import { createTheme } from '@mui/material/styles';

const font = "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

export const muiTheme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#8b5a2b', dark: '#5c3a1e', contrastText: '#ffffff' },
    success: { main: '#2f7d4f' },
    error: { main: '#b4443a' },
    warning: { main: '#b7791f' },
    background: { default: '#faf8f5', paper: '#ffffff' },
    text: { primary: '#2a1f18', secondary: '#7a6a5d' },
    divider: '#e7dfd6',
  },
  shape: { borderRadius: 10 },
  typography: {
    fontFamily: font,
    h1: { fontWeight: 600, letterSpacing: '-0.03em' },
    h2: { fontWeight: 600, letterSpacing: '-0.02em' },
    button: { textTransform: 'none', fontWeight: 600, letterSpacing: 0 },
  },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      // `busy` buttons (aria-disabled, still focusable): look unavailable without losing the focus ring
      styleOverrides: { root: { '&[aria-disabled="true"]': { opacity: 0.6, cursor: 'progress' } } },
    },
    MuiPaper: { defaultProps: { elevation: 0 }, styleOverrides: { root: { border: '1px solid #e7dfd6' } } },
    MuiTextField: { defaultProps: { size: 'small' } },
  },
});
