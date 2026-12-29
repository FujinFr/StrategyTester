// MetricsPanel — the 7 engine metrics as StatTiles; sign of the return colours it.
import { StatStrip, StatTile } from '@/common/components';
import { formatNumber, formatPercent } from '@/common/utils/format';
import type { MetricsDto } from '../types';

type Props = {
  resultMetrics: MetricsDto;
};

export default function MetricsPanel({ resultMetrics: m }: Props) {
  return (
    <StatStrip>
      <StatTile label="Rendement total" value={formatPercent(m.totalReturnPct)} delta={m.totalReturnPct} />
      <StatTile label="CAGR" value={formatPercent(m.cagrPct)} delta={m.cagrPct} />
      <StatTile label="Sharpe" value={formatNumber(m.sharpe)} />
      <StatTile label="Max drawdown" value={formatPercent(m.maxDDPct)} />
      <StatTile label="Trades gagnants" value={formatPercent(m.winRatePct)} />
      <StatTile label="Profit factor" value={formatNumber(m.profitFactor)} />
      <StatTile label="Trades" value={String(m.numTrades)} />
    </StatStrip>
  );
}
