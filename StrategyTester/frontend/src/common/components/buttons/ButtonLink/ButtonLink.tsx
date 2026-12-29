// ButtonLink — a link to a page of the app that looks like a Button: opens in a new tab, announced as a link.
import { Link } from 'react-router-dom';
import { Button as MuiButton } from '@mui/material';
import '../Button/Button.css';

export interface ButtonLinkProps {
  children: React.ReactNode;
  to: string;
  variant?: 'primary' | 'ghost';
}

export function ButtonLink({ children, to, variant = 'primary' }: ButtonLinkProps) {
  return <MuiButton component={Link} to={to} variant={variant === 'ghost' ? 'outlined' : 'contained'}>{children}</MuiButton>;
}
