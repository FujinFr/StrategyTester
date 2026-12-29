// One sentence: was the strategy worth more than doing nothing? Pure.
import { formatNumber, formatPercent } from '@/common/utils/format';
import type { MetricsDto } from '../types';

export function versusHolding(strategy: MetricsDto, holding: MetricsDto): string {
  // Each one tested, not the gap: a NaN of the engine arrives as null, which a subtraction takes for 0.
  if (![strategy, holding].every((m) => Number.isFinite(m.totalReturnPct))) return 'This strategy cannot be compared with buy and hold here.';
  const gap: number = strategy.totalReturnPct - holding.totalReturnPct;
  const points = `${formatNumber(Math.abs(gap))} points`;
  const verdict: string = Math.abs(gap) < 0.005
    ? 'This strategy earned as much as buying at the start and holding'
    : `This strategy earned ${points} ${gap > 0 ? 'more' : 'less'} than buying at the start and holding`;
  return `${verdict}. Its largest drop was ${formatPercent(strategy.maxDDPct)}, against ${formatPercent(holding.maxDDPct)}.`;
}
