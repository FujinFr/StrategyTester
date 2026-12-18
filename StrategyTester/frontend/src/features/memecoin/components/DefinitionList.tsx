// DefinitionList — label / value grid of a detail page (token identity, paper position summary).
import { Fragment } from 'react';
import './DefinitionList.css';

export interface DefinitionRow {
  label: string;
  value: React.ReactNode;
  /** Monospace and wrapped anywhere: for long addresses. */
  address?: boolean;
}

export function DefinitionList({ rows }: { rows: DefinitionRow[] }) {
  return (
    <dl className="st-deflist">
      {rows.map((row) => (
        <Fragment key={row.label}>
          <dt>{row.label}</dt>
          <dd className={row.address ? 'st-num st-deflist__address' : undefined}>{row.value}</dd>
        </Fragment>
      ))}
    </dl>
  );
}
