// Button — the only button of the app.
import './Button.css';

export interface ButtonProps {
  children: React.ReactNode;
  variant?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
  onClick?: () => void;
}

export function Button(props: ButtonProps) {
  void props;
  return null; // TODO
}
