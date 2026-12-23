// PerformanceSummary — results of the closed paper positions in stat tiles, with what they leave out and the "sample too small" warning.
import { Alert, Box, Stack } from '@mui/material';
import { StatTile } from '@/common/components';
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
          {`Échantillon trop petit : ${closedPositions} position(s) clôturée(s) sur ${performance.minClosedPositions} nécessaires. Aucune conclusion possible.`}
        </Alert>
      )}
      {unreadablePositions > 0 && (
        <Alert severity="warning">{`Résultats partiels : ${unreadablePositions} position(s) enregistrée(s) inexploitable(s).`}</Alert>
      )}
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
        <StatTile label="PnL net" value={formatSignedSol(performance.netPnlLamports)} delta={signOfLamports(performance.netPnlLamports)}
          hint={`${closedPositions} position(s) clôturée(s)`} />
        <StatTile label="Taux de réussite" value={winRateBps === null ? NOT_A_NUMBER : formatPercent(winRateBps / BPS_PER_PERCENT)}
          hint={`${performance.wins} gagnante(s) · ${performance.losses} perdante(s)`} />
        <StatTile label="Gain moyen par position" value={expectancyLamports === null ? NOT_A_NUMBER : formatSignedSol(expectancyLamports)}
          delta={expectancyLamports === null ? undefined : signOfLamports(expectancyLamports)} />
        <StatTile label="Profit factor" value={profitFactorBps === null ? NOT_A_NUMBER : formatNumber(profitFactorBps / BPS_PER_UNIT)}
          hint={profitFactorHint(performance)} />
        <StatTile label="Drawdown max" value={formatPercent(performance.maxDrawdownBps / BPS_PER_PERCENT)}
          hint={`${formatSol(performance.maxDrawdownLamports)}, sur ${formatSol(performance.initialCapitalLamports, 2)} de départ`} />
        <StatTile label="Exposition max" value={formatSol(performance.peakExposureLamports)} hint="SOL engagés en même temps" />
        <StatTile label="Hors résultats" value={formatSol(performance.unresolvedLamports)}
          hint={`${performance.graduatedPositions} graduée(s) · ${performance.unpricedPositions} sans prix de sortie`} />
        <StatTile label="Encore ouvertes" value={String(performance.openPositions)} hint="pas comptées dans les résultats" />
      </Box>
    </Stack>
  );
}

/** Null has two causes: nothing closed yet, or not a single loss. */
function profitFactorHint({ closedPositions, profitFactorBps }: PerformanceDto): string {
  if (closedPositions === 0) return 'aucune position clôturée';
  return profitFactorBps === null ? 'aucune perte' : 'total gagné / total perdu';
}
