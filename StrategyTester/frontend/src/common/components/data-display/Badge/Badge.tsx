// Badge — a small pill; the tone carries meaning (up/down/warn/mock) or brand (accent).
import './Badge.css';

export interface BadgeProps {
  children: React.ReactNode;
  tone: 'up' | 'down' | 'warn' | 'mock' | 'neutral' | 'accent';
}

export function Badge({ children, tone }: BadgeProps) {
  return <span className={`st-badge st-badge--${tone}`}>{children}</span>;
}
