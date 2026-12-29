// StatTile — one metric: label, value, optional signed delta and hint. StatStrip joins several into one block.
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
    <div className={`st-stat${tone}`}>
      <span className="st-label">{label}</span>
      <span className="st-stat__value st-num">{value}</span>
      {hint && <span className="st-stat__hint">{hint}</span>}
    </div>
  );
}

/** The figures of one report, read together: a single frame, hairlines between the tiles, as many per row as fit. */
export function StatStrip({ children }: { children: React.ReactNode }) {
  return <div className="st-stats">{children}</div>;
}
