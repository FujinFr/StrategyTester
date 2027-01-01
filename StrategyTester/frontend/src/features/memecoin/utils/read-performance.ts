// What the results of the paper positions mean, in plain words. Pure, no React.
import type { Reading } from '@/common/components';
import { countOf, formatNumber } from '@/common/utils/format';
import type { PerformanceDto } from '../types';
import { formatSol } from './amounts';
import { formatBps } from './assessment';
import { formatSignedSol, parseSignedLamports, signOfLamports } from './paper';

/**
 * How the simulator trades; the API does not serve it. Mirrors `signal_for` (memecoin/crates/worker/src/handlers/signal_sink.rs) and `FilteredBuys`
 * (handlers/filtered_buys.rs) for what each strategy buys, and `PaperConfig::default` (memecoin/crates/core/src/paper/config.rs) for the rest.
 */
export const SIMULATION_RULES: readonly Reading[] = [
  { tone: 'neutral', label: 'Buy everything', text: '0.1 SOL of every new token, good or bad, as soon as it appears. It does not look at the filters or the score.' },
  { tone: 'neutral', label: 'Filtered', text: '0.1 SOL of a token once the filters approve it, a minute or more after its creation. Once per token, and never one in mayhem mode.' },
  { tone: 'neutral', label: 'Sells', text: 'At +50%, at −25%, or after 3 minutes at most, whichever comes first.' },
  { tone: 'neutral', label: 'Price used', text: 'The one 5 seconds after each decision, with the fees: nobody gets the price of the very instant.' },
];

/** Whether the filters are worth it: compared per position, since the two strategies do not buy the same number of tokens. */
export function readComparison(baseline: PerformanceDto, filtered: PerformanceDto): Reading {
  const everything: bigint | null = parseSignedLamports(baseline.expectancyLamports ?? '');
  const chosen: bigint | null = parseSignedLamports(filtered.expectancyLamports ?? '');
  if (everything === null || chosen === null) {
    return { tone: 'neutral', label: 'Not comparable yet', text: 'Each strategy needs at least one position sold.' };
  }
  const gap: bigint = chosen - everything;
  if (gap === 0n) return { tone: 'neutral', label: 'No difference', text: 'Both strategies make the same per position.' };
  const text = `Filtered makes ${formatSol(String(gap > 0n ? gap : -gap))} ${gap > 0n ? 'more' : 'less'} per position than buying everything.`;
  if (baseline.isSampleTooSmall || filtered.isSampleTooSmall) {
    return { tone: 'warn', label: 'Too early to tell', text: `${text} One of the two has too few closed positions: it may be luck.` };
  }
  if (gap < 0n) return { tone: 'down', label: 'The filters do worse', text };
  // better than a losing strategy may still be a losing one
  const isLosing: boolean = chosen < 0n;
  return { tone: isLosing ? 'neutral' : 'up', label: isLosing ? 'The filters lose less' : 'The filters help', text };
}

export function readPerformance(performance: PerformanceDto): Reading[] {
  const leftOut: Reading[] = readLeftOut(performance);
  if (performance.closedPositions === 0) {
    return [{ tone: 'neutral', label: 'Nothing sold yet', text: 'The results start with the first position sold.' }, ...leftOut];
  }
  return [...readSample(performance), readGain(performance), readDrawdown(performance), ...leftOut];
}

function readSample({ closedPositions, isSampleTooSmall, minClosedPositions }: PerformanceDto): Reading[] {
  if (!isSampleTooSmall) return [];
  return [{ tone: 'warn', label: 'Too early to tell', text: `${closedPositions} of the ${minClosedPositions} closed positions needed. Until then, the figures may be luck.` }];
}

/** Coloured only once there are enough positions to conclude from. */
function readGain({ closedPositions, expectancyLamports, isSampleTooSmall, losses, netPnlLamports, wins }: PerformanceDto): Reading {
  const sign: number = signOfLamports(netPnlLamports);
  const label: string = sign > 0 ? 'Makes money' : sign < 0 ? 'Loses money' : 'Breaks even';
  const average: string = expectancyLamports === null ? '' : `, ${formatSignedSol(expectancyLamports)} each on average`;
  return {
    tone: isSampleTooSmall || sign === 0 ? 'neutral' : sign > 0 ? 'up' : 'down',
    label: isSampleTooSmall ? `${label} so far` : label,
    text: `${formatSignedSol(netPnlLamports)} over ${countOf(closedPositions, 'closed position')}${average}. ${formatNumber(wins, 0)} won, ${formatNumber(losses, 0)} lost.`,
  };
}

function readDrawdown({ maxDrawdownBps, maxDrawdownLamports }: PerformanceDto): Reading {
  // the two maximums may come from different falls; tested on the lamports: a fall under 0.01% rounds to 0 bps
  if (signOfLamports(maxDrawdownLamports) === 0) return { tone: 'neutral', label: 'Worst fall', text: 'The capital never fell.' };
  return { tone: 'neutral', label: 'Worst fall', text: `The closed positions took the capital down by up to ${formatBps(maxDrawdownBps)} from a high, and by up to ${formatSol(maxDrawdownLamports)}.` };
}

/** Positions without an exit price are neither won nor lost: the results say nothing of that money. */
function readLeftOut({ graduatedPositions, unpricedPositions, unresolvedLamports }: PerformanceDto): Reading[] {
  const positions: number = graduatedPositions + unpricedPositions;
  if (positions === 0) return [];
  return [{ tone: 'warn', label: 'Not counted', text: `${countOf(positions, 'position')} (${formatSol(unresolvedLamports, 2)}) had no price at the sale: the real result may be better or worse.` }];
}
