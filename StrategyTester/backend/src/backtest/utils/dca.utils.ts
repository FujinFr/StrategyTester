// Regular purchases on flat candles: when they happen, what they give. Pure. The engine is not used: it works on a fixed capital.
import { CANDLE_STRIDE } from '../../engine/interfaces/engine.interface';
import type { IDcaOutcome, IDcaPoint, IDcaRun, IPurchase } from '../interfaces/dca.interface';
import type { IFundedMarket, IFundingEffect } from '../interfaces/funding.interface';
import { openAt } from './funding.utils';

const DAY = 86_400;
const YEAR = 365 * DAY;
/** Below, a yearly rate only magnifies noise. */
const MIN_ANNUALISED_SPAN = 30 * DAY;

/** At the first candle, then at the first one that starts on or after each due date. Dates inside a hole of the history are all bought after it. */
export function planPurchases(candles: Float64Array, amount: number, everyDays: number): IPurchase[] {
  const purchases: IPurchase[] = [];
  let due: number = timeAt(candles, 0);
  for (let index = 0; index < candles.length / CANDLE_STRIDE; index++) {
    for (; due <= timeAt(candles, index); due += everyDays * DAY) purchases.push({ index, amount });
  }
  return purchases;
}

/** `cost`: share of each trade lost in fees and slippage. `end`: close of the last candle, Unix seconds. */
export function runPurchases(candles: Float64Array, purchases: IPurchase[], cost: number, end: number): IDcaRun {
  const count: number = candles.length / CANDLE_STRIDE;
  const curve: IDcaPoint[] = [];
  let [units, invested, worstLossPct, next] = [0, 0, 0, 0];
  for (let index = 0; index < count; index++) {
    for (; purchases[next]?.index === index; next++) {
      invested += purchases[next]!.amount;
      units += unitsBought(candles, purchases[next]!, cost);
    }
    const sold: number = index === count - 1 ? keptAfter(cost) : 1;
    const value: number = units * closeAt(candles, index) * sold;
    worstLossPct = Math.max(worstLossPct, 100 * (1 - value / invested));
    curve.push({ time: timeAt(candles, index), invested, value });
  }
  const finalValue: number = curve[count - 1]!.value;
  const outcome: IDcaOutcome = {
    finalValue,
    totalReturnPct: 100 * (finalValue / invested - 1),
    annualReturnPct: annualReturnPct(candles, purchases, finalValue, end),
    worstLossPct,
    averagePrice: units > 0 ? invested / units : null,
  };
  return { outcome, curve };
}

/** Every unit held pays from the first payment after its purchase, until `end`. Paid apart, out of the final value. */
export function dcaFunding(
  { candles, rates, end }: IFundedMarket, purchases: IPurchase[], cost: number, finalValue: number,
): IFundingEffect {
  let [units, invested, paid, next] = [0, 0, 0, 0];
  for (const { time, rate } of rates) {
    if (time > end) break;
    for (; next < purchases.length && timeAt(candles, purchases[next]!.index) < time; next++) {
      units += unitsBought(candles, purchases[next]!, cost);
    }
    paid += rate * units * openAt(candles, time);
  }
  for (const { amount } of purchases) invested += amount;
  paid = Math.min(paid, finalValue); // no more than what is left
  return { paid, totalReturnPct: 100 * ((finalValue - paid) / invested - 1) };
}

/** Money-weighted: the rate at which the purchases, each grown from its own date, add up to the final value. Found by bisection. */
function annualReturnPct(candles: Float64Array, purchases: IPurchase[], finalValue: number, end: number): number | null {
  if (end - timeAt(candles, 0) < MIN_ANNUALISED_SPAN) return null;
  const grownBy = (logRate: number): number => purchases.reduce(
    (sum, { index, amount }) => sum + amount * Math.exp(logRate * (end - timeAt(candles, index)) / YEAR), 0,
  );
  let [low, high] = [-50, 50]; // logarithm of the yearly growth: from nothing left to e^50
  for (let step = 0; step < 60; step++) {
    const middle: number = (low + high) / 2;
    if (grownBy(middle) < finalValue) low = middle;
    else high = middle;
  }
  return 100 * Math.expm1(high);
}

function unitsBought(candles: Float64Array, { index, amount }: IPurchase, cost: number): number {
  return (amount * keptAfter(cost)) / candles[index * CANDLE_STRIDE + 1]!;
}

/** Fees and slippage can add up to more than the trade: nothing is left then, never less. */
function keptAfter(cost: number): number {
  return Math.max(0, 1 - cost);
}

function timeAt(candles: Float64Array, index: number): number {
  return candles[index * CANDLE_STRIDE]!;
}

function closeAt(candles: Float64Array, index: number): number {
  return candles[index * CANDLE_STRIDE + 4]!;
}
