// CurveSnapshotPanel — the last bonding-curve state of a token: price, four reserves, whether the curve is complete and whether the reading is old.
// Amounts are exact u64 strings formatted through BigInt (formatSol / formatTokens), never numbers.
import { Badge, StatStrip, StatTile } from '@/common/components';
import { formatInstantSeconds } from '@/common/utils/format';
import type { CurveSnapshotDto } from '../types';
import { curveProgress, formatPrice, formatSol, formatTokens } from '../utils/amounts';
import { isStale } from '../utils/tokens';
import { CurveProgress } from './CurveProgress';
import { DataFreshnessBadge } from './DataFreshnessBadge';
import './CurveSnapshotPanel.css';

export interface CurveSnapshotPanelProps {
  /** null: no snapshot captured yet. */
  snapshot: CurveSnapshotDto | null;
  /** Epoch ms of the last request, failed or not: tells the age of the snapshot without a running clock. */
  checkedAt: number;
}

export function CurveSnapshotPanel({ snapshot, checkedAt }: CurveSnapshotPanelProps) {
  if (snapshot === null) return <p className="st-label">Aucun snapshot de la courbe pour l'instant.</p>;
  const progress: number | null = snapshot.isCurveComplete ? 1 : curveProgress(snapshot);
  return (
    <div className="st-curve-panel">
      <p className="st-curve-panel__meta">
        <span className="st-num">Lu le {formatInstantSeconds(snapshot.capturedAt)}</span>{' '}
        <Badge tone={snapshot.isCurveComplete ? 'accent' : 'neutral'}>
          {snapshot.isCurveComplete ? 'Courbe terminée' : 'Courbe en cours'}
        </Badge>{' '}
        <DataFreshnessBadge stale={isStale(snapshot.capturedAt, checkedAt)} />
      </p>
      {progress !== null && <div className="st-curve-panel__progress"><CurveProgress progress={progress} /></div>}
      <StatStrip>
        <StatTile label="Prix d'un token" value={formatPrice(snapshot)} hint="avant frais et slippage" />
        <StatTile label="SOL virtuels" value={formatSol(snapshot.virtualSolReserves)} />
        <StatTile label="SOL réels" value={formatSol(snapshot.realSolReserves)} />
        <StatTile label="Tokens virtuels" value={formatTokens(snapshot.virtualTokenReserves)} />
        <StatTile label="Tokens réels" value={formatTokens(snapshot.realTokenReserves)} />
      </StatStrip>
    </div>
  );
}
