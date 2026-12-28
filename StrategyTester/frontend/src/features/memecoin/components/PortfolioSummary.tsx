// PortfolioSummary — the paper portfolio in stat tiles: capital, realised / latent PnL, drawdown, counts.
import { Box } from '@mui/material';
import { StatTile } from '@/common/components';
import { formatPercent } from '@/common/utils/format';
import { formatSol } from '../utils/amounts';
import type { PortfolioDto } from '../types';
import { formatSignedSol, signOfLamports } from '../utils/paper';

const NO_PRICE_YET = 'pas encore de prix courant';

export function PortfolioSummary({ portfolio }: { portfolio: PortfolioDto }) {
  const skipped: number = portfolio.skippedPositions;
  return (
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
      <StatTile label="Capital initial" value={formatSol(portfolio.initialCapitalLamports, 2)} />
      <StatTile
        label="PnL réalisé"
        value={formatSignedSol(portfolio.realizedPnlLamports)}
        delta={signOfLamports(portfolio.realizedPnlLamports)}
        hint={skipped > 0 ? `PnL partiel : ${skipped} position(s) clôturée(s) sans montant lisible` : undefined}
      />
      <StatTile
        label="PnL latent"
        value={portfolio.unrealizedPnlLamports === null ? '—' : formatSignedSol(portfolio.unrealizedPnlLamports)}
        delta={portfolio.unrealizedPnlLamports === null ? undefined : signOfLamports(portfolio.unrealizedPnlLamports)}
        hint={portfolio.unrealizedPnlLamports === null ? NO_PRICE_YET : undefined}
      />
      <StatTile
        label="Drawdown max"
        value={portfolio.maxDrawdownPct === null ? '—' : formatPercent(portfolio.maxDrawdownPct)}
        hint={portfolio.maxDrawdownPct === null ? 'drawdown réalisé : voir Résultats' : undefined}
      />
      <StatTile
        label="Positions"
        value={String(portfolio.openPositions + portfolio.closedPositions + portfolio.unevaluablePositions)}
        hint={`${portfolio.openPositions} ouverte(s) · ${portfolio.closedPositions} clôturée(s) · ${portfolio.unevaluablePositions} inévaluable(s)`}
      />
    </Box>
  );
}
