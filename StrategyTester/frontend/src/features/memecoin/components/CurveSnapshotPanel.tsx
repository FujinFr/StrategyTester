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
  if (snapshot === null) return <p className="st-label">No snapshot of the curve yet.</p>;
  const progress: number | null = snapshot.isCurveComplete ? 1 : curveProgress(snapshot);
  return (
    <div className="st-curve-panel">
      <p className="st-curve-panel__meta">
        <span className="st-num">Read on {formatInstantSeconds(snapshot.capturedAt)}</span>{' '}
        <Badge tone={snapshot.isCurveComplete ? 'accent' : 'neutral'}>
          {snapshot.isCurveComplete ? 'Curve complete' : 'Curve in progress'}
        </Badge>{' '}
        <DataFreshnessBadge stale={isStale(snapshot.capturedAt, checkedAt)} />
      </p>
      {progress !== null && <div className="st-curve-panel__progress"><CurveProgress progress={progress} /></div>}
      <StatStrip>
        <StatTile label="Price of a token" value={formatPrice(snapshot)} hint="before fees and slippage" />
        <StatTile label="Virtual SOL" value={formatSol(snapshot.virtualSolReserves)} />
        <StatTile label="Real SOL" value={formatSol(snapshot.realSolReserves)} />
        <StatTile label="Virtual tokens" value={formatTokens(snapshot.virtualTokenReserves, 0)} />
        <StatTile label="Real tokens" value={formatTokens(snapshot.realTokenReserves, 0)} />
      </StatStrip>
    </div>
  );
}
