// Badge — a short status label; its tone carries a MEANING (tokens.css).
import './Badge.css';

export interface BadgeProps {
  children: React.ReactNode;
  tone: 'up' | 'down' | 'warn' | 'mock' | 'neutral' | 'accent';
}

export function Badge(props: BadgeProps) {
  void props;
  return null; // TODO
}
