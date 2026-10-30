// StatTile — one metric: label, big mono value, optional delta.
import './StatTile.css';

export interface StatTileProps {
  label: string;
  value: string;
  /** Signed change; its sign picks the up/down colour. */
  delta?: number;
  hint?: string;
}

export function StatTile(props: StatTileProps) {
  void props;
  return null; // TODO
}
