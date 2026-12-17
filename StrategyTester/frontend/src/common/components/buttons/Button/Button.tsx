// Button — the design-system button, on MUI. primary = filled brown, ghost = outlined, danger = red.
import { Button as MuiButton } from '@mui/material';
import './Button.css';

export interface ButtonProps {
  children: React.ReactNode;
  variant?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  /** Work in progress: the button stays focusable and announced as unavailable (aria-disabled), clicks are ignored.
   *  Unlike `disabled`, keyboard focus is not thrown back to <body>. */
  busy?: boolean;
  onClick?: () => void;
  type?: 'button' | 'submit';
}

export function Button({ children, variant = 'primary', disabled, busy = false, onClick, type = 'button' }: ButtonProps) {
  return (
    <MuiButton
      type={type}
      variant={variant === 'ghost' ? 'outlined' : 'contained'}
      color={variant === 'danger' ? 'error' : 'primary'}
      disabled={disabled}
      aria-disabled={busy || undefined}
      onClick={busy ? undefined : onClick}
    >
      {children}
    </MuiButton>
  );
}
