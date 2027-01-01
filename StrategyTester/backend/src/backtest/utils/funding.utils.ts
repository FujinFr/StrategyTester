// What the funding of the perps costs to the trades of a result. Pure. An estimate: the engine does not know about it.
import { isoDate } from '../../common/utils/iso-date';
import { CANDLE_STRIDE, ESide, type ITrade } from '../../engine/interfaces/engine.interface';
import type { IFundingRate } from '../../market-data/interfaces/funding.interface';
import type { IFundedMarket, IFundingEffect } from '../interfaces/funding.interface';

const HOUR = 3_600;
/** A coin may be listed at the end of its first day. */
const MAX_FIRST_SILENCE = 24 * HOUR;
/** Paid every hour, every 8 hours in the first weeks of Hyperliquid: a longer silence is a hole. */
const MAX_SILENCE = 9 * HOUR;

/**
 * A trade holds `capital × price / entry price`, and a long pays `rate` of it every hour (a short receives it).
 * The price of an hour is the open of the candle in progress. The return keeps the one of the engine as its base:
 * without funding, it is the same to the last digit.
 */
export function applyFunding(
  { trades, totalReturnPct }: { trades: ITrade[]; totalReturnPct: number }, market: IFundedMarket, initialCapital: number,
): IFundingEffect {
  let capital: number = initialCapital;
  let paid = 0;
  /** What is left of the final capital of the engine, as a share. */
  let left = 1;
  for (const trade of trades) {
    const growth: number = 1 + trade.returnPct / 100;
    if (growth <= 0) break; // the trade alone lost everything
    const cost: number = Math.min(growth, costOfTrade(trade, market)); // no more than what is left
    const growthAfter: number = growth - cost;
    paid += capital * cost;
    capital *= growthAfter;
    left *= growthAfter / growth;
  }
  return { paid, totalReturnPct: left === 1 ? totalReturnPct : ((1 + totalReturnPct / 100) * left - 1) * 100 };
}

/** As a share of the capital at the entry. The hour of the entry is not paid, the one of the exit is: two trades in a row never pay the same hour. */
function costOfTrade(trade: ITrade, { candles, end, rates }: IFundedMarket): number {
  const { side, entryTime, entryPrice }: ITrade = trade;
  const exitTime: number = isStillOpen(trade, candles) ? end : trade.exitTime;
  let sum = 0;
  for (let i = firstAfter(entryTime, rates.length, (k) => rates[k]!.time); i < rates.length && rates[i]!.time <= exitTime; i++) {
    sum += rates[i]!.rate * openAt(candles, rates[i]!.time);
  }
  return (side === ESide.SHORT ? -sum : sum) / entryPrice;
}

/** The engine closes the last position at the close of the last candle, but dates it from its open. */
function isStillOpen({ exitTime, exitPrice }: ITrade, candles: Float64Array): boolean {
  const last: number = candles.length - CANDLE_STRIDE;
  return exitTime === candles[last] && exitPrice === candles[last + 4];
}

/** Open of the last candle that started at or before `time`. */
export function openAt(candles: Float64Array, time: number): number {
  const next: number = firstAfter(time, candles.length / CANDLE_STRIDE, (k) => candles[k * CANDLE_STRIDE]!);
  return candles[Math.max(0, next - 1) * CANDLE_STRIDE + 1]!;
}

/** Index of the first of `count` sorted times that is strictly after `time`; `count` when there is none. */
function firstAfter(time: number, count: number, timeAt: (index: number) => number): number {
  let low = 0;
  let high: number = count;
  while (low < high) {
    const middle: number = (low + high) >>> 1;
    if (timeAt(middle) <= time) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Why the rates do not cover the dates (Unix seconds), or null when they do: a sum with a hole would pass for a small cost. */
export function missingFundingProblem(rates: IFundingRate[], begin: number, end: number): string | null {
  if (rates.length === 0 && end - begin >= HOUR) return noHistory(begin, end);
  let last: number = begin;
  for (const time of [...rates.map((rate) => rate.time), end]) {
    if (time - last > (last === begin ? MAX_FIRST_SILENCE : MAX_SILENCE)) return noHistory(last, time);
    last = time;
  }
  return null;
}

function noHistory(from: number, to: number): string {
  return `Hyperliquid has no funding history between ${isoDate(from)} and ${isoDate(to)}.`;
}
