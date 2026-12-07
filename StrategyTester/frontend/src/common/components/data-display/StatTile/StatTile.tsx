// StatTile — one metric: small label, big mono value, optional signed delta and hint.
import { Paper } from '@mui/material';
import './StatTile.css';

export interface StatTileProps {
  label: string;
  value: string;
  /** Signed change; its sign picks the up/down colour. */
  delta?: number;
  hint?: string;
}

export function StatTile({ label, value, delta, hint }: StatTileProps) {
  const tone = delta === undefined || delta === 0 ? '' : delta > 0 ? ' st-stat--up' : ' st-stat--down';
  return (
    <Paper className={`st-stat${tone}`}>
      <span className="st-overline">{label}</span>
      <span className="st-stat__value">{value}</span>
      {hint && <span className="st-stat__hint">{hint}</span>}
    </Paper>
  );
}
