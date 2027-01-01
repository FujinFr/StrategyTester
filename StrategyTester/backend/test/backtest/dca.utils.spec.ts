import type { IPurchase } from '../../src/backtest/interfaces/dca.interface';
import { dcaFunding, planPurchases, runPurchases } from '../../src/backtest/utils/dca.utils';
import type { ICandle } from '../../src/market-data/interfaces/candle.interface';
import { toFlatCandles } from '../../src/market-data/utils/candles.utils';

const DAY = 86_400;
/** One candle per given day; opens and closes may differ. */
const candlesOn = (days: number[], opens: number[], closes: number[] = opens): Float64Array => toFlatCandles(
  days.map((day, i): ICandle => ({ time: day * DAY, open: opens[i]!, high: 1, low: 1, close: closes[i]!, volume: 1 })),
);
const daily = (opens: number[], closes?: number[]): Float64Array => candlesOn(opens.map((_, i) => i), opens, closes);
const indexes = (purchases: IPurchase[]): number[] => purchases.map(({ index }) => index);

describe('planPurchases', () => {
  it('buys on the first candle, then every few days', () => {
    expect(planPurchases(daily(Array(8).fill(1)), 50, 3)).toEqual([{ index: 0, amount: 50 }, { index: 3, amount: 50 }, { index: 6, amount: 50 }]);
  });

  it('buys once a day on shorter candles', () => {
    const everySixHours = candlesOn([0, 0.25, 0.5, 0.75, 1, 1.25], Array(6).fill(1));
    expect(indexes(planPurchases(everySixHours, 50, 1))).toEqual([0, 4]);
  });

  it('a hole delays the purchases without moving the next ones, nor losing any', () => {
    const holed = candlesOn([0, 1, 5, 6], [1, 1, 1, 1]);
    expect(indexes(planPurchases(holed, 50, 2))).toEqual([0, 2, 2, 3]);
  });
});

describe('runPurchases', () => {
  const at = (...list: number[]): IPurchase[] => list.map((index) => ({ index, amount: 100 }));

  it('buys at the open, values at the close', () => {
    // 1 unit at 100, then 2 units at 50; the last close is 80
    const { outcome, curve } = runPurchases(daily([100, 50], [60, 80]), at(0, 1), 0, 2 * DAY);
    expect(curve).toEqual([{ time: 0, invested: 100, value: 60 }, { time: DAY, invested: 200, value: 240 }]);
    expect(outcome.finalValue).toBe(240);
    expect(outcome.totalReturnPct).toBeCloseTo(20, 9);
    expect(outcome.averagePrice).toBeCloseTo(200 / 3, 9);
    expect(outcome.worstLossPct).toBeCloseTo(40, 9);
  });

  it('pays the costs on every purchase and on the final sale', () => {
    const { outcome } = runPurchases(daily([100, 100]), at(0, 1), 0.01, 2 * DAY);
    expect(outcome.finalValue).toBeCloseTo(200 * 0.99 * 0.99, 9);
    expect(outcome.averagePrice).toBeCloseTo(100 / 0.99, 9);
  });

  it('never goes below nothing, whatever the costs', () => {
    const { outcome } = runPurchases(daily(Array(40).fill(100)), at(0), 1.1, 40 * DAY);
    expect(outcome).toEqual({ finalValue: 0, totalReturnPct: -100, annualReturnPct: -100, worstLossPct: 100, averagePrice: null });
  });

  it('gives the yearly rate of a single purchase', () => {
    const { outcome } = runPurchases(candlesOn([0, 729], [100, 100], [100, 121]), at(0), 0, 730 * DAY);
    expect(outcome.annualReturnPct).toBeCloseTo(10, 9);
  });

  it('counts every purchase from its own date', () => {
    // at 10 % a year: 100 × 1.1² + 100 × 1.1 = 231, for 2 × 100 put in
    const { outcome } = runPurchases(candlesOn([0, 365, 729], [100, 100, 100], [100, 100, 115.5]), at(0, 1), 0, 730 * DAY);
    expect(outcome.totalReturnPct).toBeCloseTo(15.5, 9);
    expect(outcome.annualReturnPct).toBeCloseTo(10, 9);
  });

  it('gives the yearly rate of an extreme month', () => {
    const { outcome } = runPurchases(daily([1, ...Array(29).fill(100)]), at(0), 0, 30 * DAY);
    expect(Math.log1p(outcome.annualReturnPct! / 100)).toBeCloseTo((365 / 30) * Math.log(100), 9);
  });

  it('gives no yearly rate under 30 days', () => {
    expect(runPurchases(daily(Array(29).fill(1)), at(0), 0, 29 * DAY).outcome.annualReturnPct).toBeNull();
    expect(runPurchases(daily(Array(30).fill(1)), at(0), 0, 30 * DAY).outcome.annualReturnPct).toBeCloseTo(0, 9);
  });

  it('does not depend on the scale of the prices', () => {
    const prices = [100, 80, 120, 90];
    const tiny = runPurchases(daily(prices.map((p) => p * 1e-9)), at(0, 2), 0.001, 4 * DAY).outcome;
    expect(tiny.totalReturnPct).toBeCloseTo(runPurchases(daily(prices), at(0, 2), 0.001, 4 * DAY).outcome.totalReturnPct, 9);
  });
});

describe('dcaFunding', () => {
  const candles = daily([100, 200, 200]);
  const buys: IPurchase[] = [{ index: 0, amount: 100 }, { index: 1, amount: 200 }]; // 1 unit, then 1 more
  const on = (...payments: [number, number][]) => ({ candles, end: 3 * DAY, rates: payments.map(([day, rate]) => ({ time: day * DAY, rate })) });

  it('a unit pays from the first payment after its purchase, at the price of the candle in progress', () => {
    // day 0: nothing yet; day 1: 1 unit × 200; day 1.5: 2 units × 200
    const effect = dcaFunding(on([0, 0.5], [1, 0.01], [1.5, 0.01]), buys, 0, 400);
    expect(effect.paid).toBeCloseTo(2 + 4, 9);
    expect(effect.totalReturnPct).toBeCloseTo(100 * (394 / 300 - 1), 9);
  });

  it('a negative rate is received, a payment after the end is ignored', () => {
    expect(dcaFunding(on([2, -0.01], [4, 0.5]), buys, 0, 400).paid).toBeCloseTo(-4, 9);
  });

  it('never takes more than what is left', () => {
    expect(dcaFunding(on([2, 5]), buys, 0, 400)).toEqual({ paid: 400, totalReturnPct: -100 });
  });
});
