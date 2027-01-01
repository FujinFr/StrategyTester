// How much of a result is luck: the same trades drawn again at random, many times (a bootstrap). Pure and repeatable.
import type { TradeDto } from '../types';

/** Under this number of trades, redraws only repeat the same few figures: no result is given. */
export const MIN_TRADES = 20;
export const DRAWS = 1_000;

/** What the redraws give, in percent. "Bad" and "good" each leave one redraw in twenty beyond them. */
export interface Luck {
  losingPct: number;
  badReturnPct: number;
  medianReturnPct: number;
  goodReturnPct: number;
  /** Drop only exceeded by one redraw in twenty, read at trade closings: the drop during a trade is not seen. */
  badDrawdownPct: number;
}

/**
 * Each redraw takes as many trades as the backtest, at random and with repeats, and compounds them (the engine puts the
 * whole capital in each trade). null when there are too few trades, or returns
 * that cannot be computed.
 */
export function measureLuck(trades: TradeDto[]): Luck | null {
  if (trades.length < MIN_TRADES || !trades.every((t) => Number.isFinite(t.returnPct))) return null;
  const growths: number[] = trades.map((t) => Math.max(0, 1 + t.returnPct / 100)); // a ruined account stays at zero
  const random: () => number = seededRandom(growths.length);
  const draws: Draw[] = Array.from({ length: DRAWS }, () => drawOnce(growths, random));
  if (!draws.every((d) => Number.isFinite(d.returnPct))) return null; // too large to be counted
  const returns: number[] = draws.map((d) => d.returnPct).sort(ascending);
  const drawdowns: number[] = draws.map((d) => d.drawdownPct).sort(ascending);
  return {
    losingPct: (returns.filter((r) => r < 0).length / DRAWS) * 100,
    badReturnPct: atShare(returns, 0.05),
    medianReturnPct: atShare(returns, 0.5),
    goodReturnPct: atShare(returns, 0.95),
    badDrawdownPct: atShare(drawdowns, 0.95),
  };
}

interface Draw {
  returnPct: number;
  drawdownPct: number;
}

function drawOnce(growths: number[], random: () => number): Draw {
  let capital = 1;
  let high = 1;
  let drawdown = 0;
  for (let i = 0; i < growths.length; i++) {
    capital *= growths[Math.floor(random() * growths.length)]!;
    high = Math.max(high, capital);
    drawdown = Math.max(drawdown, 1 - capital / high);
  }
  return { returnPct: (capital - 1) * 100, drawdownPct: drawdown * 100 };
}

/**
 * Numbers in [0, 1[, the same ones for the same seed (mulberry32): a report opened twice must show the same figures,
 * which Math.random cannot do.
 */
function seededRandom(seed: number): () => number {
  let state: number = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed: number = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

const ascending = (a: number, b: number): number => a - b;

/** The value under which `share` of the sorted figures sit. */
function atShare(sorted: number[], share: number): number {
  return sorted[Math.round(share * (sorted.length - 1))]!;
}
