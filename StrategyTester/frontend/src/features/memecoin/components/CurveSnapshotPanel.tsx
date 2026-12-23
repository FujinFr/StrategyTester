// CurveSnapshotPanel — the last bonding-curve state of a token: four reserves + whether the curve is complete.
// Amounts are exact u64 strings formatted through BigInt (formatSol / formatTokens), never numbers.
import { Badge, StatTile } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import { formatSol, formatTokens } from '../utils/amounts';
import type { CurveSnapshotDto } from '../types';
import './CurveSnapshotPanel.css';

export interface CurveSnapshotPanelProps {
  /** null: no snapshot captured yet. */
  snapshot: CurveSnapshotDto | null;
}

export function CurveSnapshotPanel({ snapshot }: CurveSnapshotPanelProps) {
  if (snapshot === null) return <p className="st-overline">Aucun snapshot de la courbe pour l'instant.</p>;
  return (
    <div className="st-curve-panel">
      <p className="st-curve-panel__meta">
        <span className="st-num">Lu le {formatInstant(snapshot.capturedAt)}</span>{' '}
        <Badge tone={snapshot.isCurveComplete ? 'accent' : 'neutral'}>
          {snapshot.isCurveComplete ? 'Courbe terminée' : 'Courbe en cours'}
        </Badge>
      </p>
      <div className="st-curve-panel__tiles">
        <StatTile label="SOL virtuels" value={formatSol(snapshot.virtualSolReserves)} />
        <StatTile label="SOL réels" value={formatSol(snapshot.realSolReserves)} />
        <StatTile label="Tokens virtuels" value={formatTokens(snapshot.virtualTokenReserves)} />
        <StatTile label="Tokens réels" value={formatTokens(snapshot.realTokenReserves)} />
      </div>
    </div>
  );
}
