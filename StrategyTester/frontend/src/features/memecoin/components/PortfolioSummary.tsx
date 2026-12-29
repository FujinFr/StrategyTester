// PortfolioSummary — the paper portfolio in stat tiles: capital, realised / latent PnL, drawdown, counts.
import { StatStrip, StatTile } from '@/common/components';
import { formatPercent } from '@/common/utils/format';
import { formatSol } from '../utils/amounts';
import type { PortfolioDto } from '../types';
import { formatSignedSol, signOfLamports } from '../utils/paper';

const NO_PRICE_YET = 'no current price yet';

export function PortfolioSummary({ portfolio }: { portfolio: PortfolioDto }) {
  const skipped: number = portfolio.skippedPositions;
  return (
    <StatStrip>
      <StatTile label="Initial capital" value={formatSol(portfolio.initialCapitalLamports, 2)} />
      <StatTile
        label="Realised PnL"
        value={formatSignedSol(portfolio.realizedPnlLamports)}
        delta={signOfLamports(portfolio.realizedPnlLamports)}
        hint={skipped > 0 ? `Partial PnL: ${skipped} closed position(s) without a readable amount` : undefined}
      />
      <StatTile
        label="Unrealised PnL"
        value={portfolio.unrealizedPnlLamports === null ? '—' : formatSignedSol(portfolio.unrealizedPnlLamports)}
        delta={portfolio.unrealizedPnlLamports === null ? undefined : signOfLamports(portfolio.unrealizedPnlLamports)}
        hint={portfolio.unrealizedPnlLamports === null ? NO_PRICE_YET : undefined}
      />
      <StatTile
        label="Max drawdown"
        value={portfolio.maxDrawdownPct === null ? '—' : formatPercent(portfolio.maxDrawdownPct)}
        hint={portfolio.maxDrawdownPct === null ? 'realised drawdown: see Paper results' : undefined}
      />
      <StatTile
        label="Positions"
        value={String(portfolio.openPositions + portfolio.closedPositions + portfolio.unevaluablePositions)}
        hint={`${portfolio.openPositions} open · ${portfolio.closedPositions} closed · ${portfolio.unevaluablePositions} not valued`}
      />
    </StatStrip>
  );
}
