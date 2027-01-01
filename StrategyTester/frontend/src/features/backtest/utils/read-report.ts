// The report in plain words: what happened, then the reasons to trust it or not. Pure.
import { formatNumber, formatPercent, formatUtcDay } from '@/common/utils/format';
import type { BacktestReport, BacktestResponse, MetricsDto, TestedStrategy, TradeDto } from '../types';
import { returnsByYear, summarizeConsistency, type Consistency } from './consistency';
import { MIN_TRADES, measureLuck, type Luck } from './luck';
import { versusHolding } from './versus-holding';

export interface Reading {
  tone: 'up' | 'down' | 'warn';
  label: string;
  text: string;
}

/** Above this share of losing redraws, the order and choice of the trades decided as much as the strategy. */
const MAX_LOSING_REDRAWS_PCT = 10;

export function reportTitle({ equity, metrics }: BacktestReport): string {
  const first: number = equity[0]?.equity ?? NaN;
  const last: number = equity[equity.length - 1]?.equity ?? NaN; // no .at(): Safari < 15.4
  if (metrics.numTrades === 0) return 'The strategy never traded';
  return `${formatNumber(first, 0)} became ${formatNumber(last, 0)}`;
}

/** "Calm uptrend on BTC, 1d candles, 01/01/2026 to 01/01/2027, fees 10 bps" */
export function describeTested({ name, market }: TestedStrategy): string {
  const slippage: string = market.slippageBps > 0 ? `, slippage ${market.slippageBps} bps` : '';
  return `${name} on ${market.coin}, ${market.interval} candles, ${formatUtcDay(market.beginTime)} to ${formatUtcDay(market.endTime)}, fees ${market.feeBps} bps${slippage}.`;
}

/** In the order a careful reader would ask. Nothing is said of a figure the engine could not compute. */
export function readReport(result: BacktestResponse): Reading[] {
  const { metrics, trades, buyAndHold } = result;
  if (trades.length === 0) return [{ tone: 'warn', label: 'Nothing to judge', text: 'Its conditions were never met on this period. Try a longer one, or another asset.' }];
  return [
    buyAndHold && readHolding(metrics, buyAndHold.metrics),
    readDrop(metrics),
    readBestTrade(result),
    readLuck(trades),
  ].filter((reading) => reading !== undefined);
}

function readHolding(strategy: MetricsDto, holding: MetricsDto): Reading | undefined {
  if (![strategy, holding].every((m) => Number.isFinite(m.totalReturnPct))) return undefined;
  const isBetter: boolean = strategy.totalReturnPct > holding.totalReturnPct;
  return { tone: isBetter ? 'up' : 'down', label: isBetter ? 'Better than holding' : 'No better than holding', text: versusHolding(strategy, holding) };
}

function readDrop({ maxDDPct }: MetricsDto): Reading | undefined {
  if (!Number.isFinite(maxDDPct)) return undefined;
  return {
    tone: maxDDPct >= 30 ? 'down' : maxDDPct >= 15 ? 'warn' : 'up',
    label: `Worst drop: ${formatPercent(maxDDPct, 0)}`,
    text: `At its worst, each 1,000 of an earlier high had become ${formatNumber(1000 - maxDDPct * 10, 0)}. Would you have held on?`,
  };
}

function readBestTrade(result: BacktestResponse): Reading | undefined {
  const { withoutBestTradePct: without }: Consistency = summarizeConsistency(result, returnsByYear(result.equity));
  if (without === null || !(result.metrics.totalReturnPct > 0)) return undefined; // a loss owes nothing to its best trade
  const text = `Without its best trade, the return would be about ${formatPercent(without)} instead of ${formatPercent(result.metrics.totalReturnPct)}.`;
  return without > 0 ? { tone: 'up', label: 'Holds without its best trade', text } : { tone: 'down', label: 'Hangs on one trade', text };
}

function readLuck(trades: TradeDto[]): Reading | undefined {
  if (trades.length < MIN_TRADES) {
    const count = `${trades.length} ${trades.length === 1 ? 'trade' : 'trades'}`;
    return { tone: 'warn', label: 'Too few trades', text: `${count}: at least ${MIN_TRADES} are needed to tell a method from luck. Try a longer period or shorter candles.` };
  }
  const luck: Luck | null = measureLuck(trades);
  if (luck === null) return undefined;
  const isSolid: boolean = luck.losingPct <= MAX_LOSING_REDRAWS_PCT;
  return {
    tone: isSolid ? 'up' : 'warn',
    label: isSolid ? 'Rarely loses when redrawn' : 'Luck may explain it',
    text: `Its trades drawn again at random lose money ${formatPercent(luck.losingPct, 0)} of the time.`,
  };
}
