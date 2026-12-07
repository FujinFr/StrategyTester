// Loader — the "work in progress" bar of a page (MUI LinearProgress). Renders nothing when not active.
import { LinearProgress } from '@mui/material';

export interface LoaderProps {
  active: boolean;
  /** Read by screen readers, e.g. "Backtest en cours". */
  label: string;
}

export function Loader({ active, label }: LoaderProps) {
  return active ? <LinearProgress aria-label={label} /> : null;
}
