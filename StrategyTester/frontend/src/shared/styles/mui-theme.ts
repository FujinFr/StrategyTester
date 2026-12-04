// MUI theme mirroring tokens.css (dark), so MUI components match the design system.
// Hex values are duplicated from tokens.css on purpose: MUI computes hover/contrast colours
// from them and cannot read CSS variables at build time.
import { createTheme } from '@mui/material/styles';

export const muiTheme = createTheme({
  palette: {
    mode: 'dark',
    primary: { main: '#3dd6f5' },
    success: { main: '#22c55e' },
    error: { main: '#f43f5e' },
    warning: { main: '#f5a524' },
    background: { default: '#0b0e14', paper: '#121722' },
    text: { primary: '#e6e9ef', secondary: '#8b95a7' },
    divider: '#263043',
  },
  shape: { borderRadius: 8 },
  typography: { fontFamily: "'Inter', system-ui, 'Segoe UI', Roboto, sans-serif" },
});
