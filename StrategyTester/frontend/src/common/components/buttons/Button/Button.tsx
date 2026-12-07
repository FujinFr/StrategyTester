// Button — the design-system button, on MUI. primary = filled brown, ghost = outlined, danger = red.
import { Button as MuiButton } from '@mui/material';
import './Button.css';

export interface ButtonProps {
  children: React.ReactNode;
  variant?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  onClick?: () => void;
  type?: 'button' | 'submit';
}

export function Button({ children, variant = 'primary', disabled, onClick, type = 'button' }: ButtonProps) {
  return (
    <MuiButton
      type={type}
      variant={variant === 'ghost' ? 'outlined' : 'contained'}
      color={variant === 'danger' ? 'error' : 'primary'}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </MuiButton>
  );
}
