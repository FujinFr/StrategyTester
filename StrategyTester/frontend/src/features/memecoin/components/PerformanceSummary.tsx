// PerformanceSummary — results of the closed paper positions in stat tiles, with what they leave out and the "sample too small" warning.
import { Alert, Stack } from '@mui/material';
import { StatStrip, StatTile } from '@/common/components';
import { formatNumber, formatPercent, NOT_A_NUMBER } from '@/common/utils/format';
import type { PerformanceDto } from '../types';
import { formatSol } from '../utils/amounts';
import { formatSignedSol, signOfLamports } from '../utils/paper';

const BPS_PER_PERCENT = 100;
const BPS_PER_UNIT = 10_000;

export function PerformanceSummary({ performance }: { performance: PerformanceDto }) {
  const { closedPositions, expectancyLamports, profitFactorBps, winRateBps, unreadablePositions } = performance;
  return (
    <Stack spacing={2}>
      {performance.isSampleTooSmall && (
        <Alert severity="warning">
          {`Sample too small: ${closedPositions} closed position(s) out of the ${performance.minClosedPositions} needed. No conclusion possible.`}
        </Alert>
      )}
      {unreadablePositions > 0 && (
        <Alert severity="warning">{`Partial results: ${unreadablePositions} stored position(s) could not be read.`}</Alert>
      )}
      <StatStrip>
        <StatTile label="Net PnL" value={formatSignedSol(performance.netPnlLamports)} delta={signOfLamports(performance.netPnlLamports)}
          hint={`${closedPositions} closed position(s)`} />
        <StatTile label="Win rate" value={winRateBps === null ? NOT_A_NUMBER : formatPercent(winRateBps / BPS_PER_PERCENT)}
          hint={`${performance.wins} won · ${performance.losses} lost`} />
        <StatTile label="Average gain per position" value={expectancyLamports === null ? NOT_A_NUMBER : formatSignedSol(expectancyLamports)}
          delta={expectancyLamports === null ? undefined : signOfLamports(expectancyLamports)} />
        <StatTile label="Profit factor" value={profitFactorBps === null ? NOT_A_NUMBER : formatNumber(profitFactorBps / BPS_PER_UNIT)}
          hint={profitFactorHint(performance)} />
        <StatTile label="Max drawdown" value={formatPercent(performance.maxDrawdownBps / BPS_PER_PERCENT)}
          hint={`${formatSol(performance.maxDrawdownLamports)}, from ${formatSol(performance.initialCapitalLamports, 2)} at the start`} />
        <StatTile label="Max exposure" value={formatSol(performance.peakExposureLamports)} hint="SOL committed at the same time" />
        <StatTile label="Left out of the results" value={formatSol(performance.unresolvedLamports)}
          hint={`${performance.graduatedPositions} graduated · ${performance.unpricedPositions} without an exit price`} />
        <StatTile label="Still open" value={String(performance.openPositions)} hint="not counted in the results" />
      </StatStrip>
    </Stack>
  );
}

/** Null has two causes: nothing closed yet, or not a single loss. */
function profitFactorHint({ closedPositions, profitFactorBps }: PerformanceDto): string {
  if (closedPositions === 0) return 'no closed position';
  return profitFactorBps === null ? 'no loss' : 'total won / total lost';
}
