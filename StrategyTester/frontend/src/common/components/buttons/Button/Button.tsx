// Button — the design-system button, on MUI. primary = filled brown, ghost = outlined, danger = red.
import { Button as MuiButton } from '@mui/material';
import './Button.css';

export interface ButtonProps {
  children: React.ReactNode;
  variant?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  /** Work in progress: the button stays focusable and announced as unavailable (aria-disabled), clicks are ignored —
   *  a busy submit button does not submit its form either. Unlike `disabled`, keyboard focus is not thrown back to <body>. */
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
      onClick={(event: React.MouseEvent<HTMLButtonElement>) => {
        // aria-disabled alone blocks nothing: cancel the click, which also cancels a form submission (Enter included)
        if (busy) {
          event.preventDefault();
          return;
        }
        onClick?.();
      }}
    >
      {children}
    </MuiButton>
  );
}
