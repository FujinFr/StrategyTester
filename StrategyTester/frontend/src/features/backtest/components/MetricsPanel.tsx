// MetricsPanel — the 7 engine metrics as StatTiles; sign of the return colours it. Buy and hold is said under those it can be compared on.
import { StatStrip, StatTile } from '@/common/components';
import { formatNumber, formatPercent } from '@/common/utils/format';
import type { MetricsDto } from '../types';

type Props = {
  resultMetrics: MetricsDto;
  holding?: MetricsDto;
};

export default function MetricsPanel({ resultMetrics: m, holding }: Props) {
  const hint = (id: keyof MetricsDto, format: (value: number) => string) => holding && `Holding: ${format(holding[id])}`;
  return (
    <StatStrip>
      <StatTile label="Total return" value={formatPercent(m.totalReturnPct)} delta={m.totalReturnPct} hint={hint('totalReturnPct', formatPercent)} />
      <StatTile label="Return per year" value={formatPercent(m.cagrPct)} delta={m.cagrPct} hint={hint('cagrPct', formatPercent)} />
      <StatTile label="Sharpe ratio" value={formatNumber(m.sharpe)} hint={hint('sharpe', formatNumber)} />
      <StatTile label="Worst drop" value={formatPercent(m.maxDDPct)} hint={hint('maxDDPct', formatPercent)} />
      <StatTile label="Winning trades" value={formatPercent(m.winRatePct)} />
      <StatTile label="Profit factor" value={formatNumber(m.profitFactor)} hint="Won for each 1 lost" />
      <StatTile label="Trades" value={String(m.numTrades)} />
    </StatStrip>
  );
}
