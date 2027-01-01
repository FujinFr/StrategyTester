import type { IFundedMarket } from '../../src/backtest/interfaces/funding.interface';
import { applyFunding, missingFundingProblem } from '../../src/backtest/utils/funding.utils';
import { ESide, type ITrade } from '../../src/engine/interfaces/engine.interface';
import type { ICandle } from '../../src/market-data/interfaces/candle.interface';
import type { IFundingRate } from '../../src/market-data/interfaces/funding.interface';
import { toFlatCandles } from '../../src/market-data/utils/candles.utils';

const HOUR = 3_600;
const candlesAt = (opens: number[]): Float64Array => toFlatCandles(
  opens.map((open, i): ICandle => ({ time: i * HOUR, open, high: open, low: open, close: open, volume: 1 })),
);
const trade = (side: ESide, entry: number, exit: number, returnPct = 0, entryPrice = 100): ITrade => (
  { side, entryTime: entry * HOUR, entryPrice, exitTime: exit * HOUR, exitPrice: entryPrice, returnPct }
);
const ratesAt = (rates: number[]): IFundingRate[] => rates.map((rate, i) => ({ time: i * HOUR, rate }));
/** `closeHour`: when the last candle closes; later than every payment unless a test says so. */
const mk = (candles: Float64Array, rates: IFundingRate[], closeHour = 1_000): IFundedMarket => ({ candles, rates, end: closeHour * HOUR });
const flat = candlesAt([100, 100, 100, 100, 100, 100]);

describe('applyFunding', () => {
  it('a long pays a positive rate, a short receives it', () => {
    const rates = ratesAt([0, 0.01, 0.01, 0, 0, 0]);
    const long = applyFunding({ trades: [trade(ESide.LONG, 0, 3)], totalReturnPct: 0 }, mk(flat, rates), 1_000);
    expect(long.paid).toBeCloseTo(20, 9);
    expect(long.totalReturnPct).toBeCloseTo(-2, 9);
    const short = applyFunding({ trades: [trade(ESide.SHORT, 0, 3)], totalReturnPct: 0 }, mk(flat, rates), 1_000);
    expect(short.paid).toBeCloseTo(-20, 9);
    expect(short.totalReturnPct).toBeCloseTo(2, 9);
  });

  it('counts the hours held only: not the one of the entry, the one of the exit included, none in between trades', () => {
    const rates = ratesAt([0.5, 0.01, 0.02, 0.5, 0.04, 0.5]);
    const trades = [trade(ESide.LONG, 0, 2), trade(ESide.LONG, 3, 4)];
    // 1 000 pays 3 %, then the 970 left pay 4 %
    expect(applyFunding({ trades, totalReturnPct: 0 }, mk(flat, rates), 1_000).paid).toBeCloseTo(30 + 38.8, 9);
  });

  it('pays on the value of the position at that hour, not at the entry', () => {
    const candles = candlesAt([100, 100, 200, 200]);
    const rates = ratesAt([0, 0.01, 0.01, 0]);
    expect(applyFunding({ trades: [trade(ESide.LONG, 0, 3)], totalReturnPct: 0 }, mk(candles, rates), 1_000).paid).toBeCloseTo(10 + 20, 9);
  });

  it('takes the candle in progress when payments fall inside a longer candle', () => {
    const daily = toFlatCandles([100, 200].map((open, i): ICandle => ({ time: i * 24 * HOUR, open, high: open, low: open, close: open, volume: 1 })));
    const rates = [{ time: 23 * HOUR, rate: 0.01 }, { time: 24 * HOUR, rate: 0.01 }, { time: 25 * HOUR, rate: 0.01 }];
    expect(applyFunding({ trades: [trade(ESide.LONG, 0, 25)], totalReturnPct: 0 }, mk(daily, rates, 48), 1_000).paid).toBeCloseTo(10 + 20 + 20, 9);
  });

  it('a position still open at the end pays until the last candle closes, one closed at its open does not', () => {
    const daily = toFlatCandles([0, 1].map((i): ICandle => ({ time: i * 24 * HOUR, open: 100, high: 110, low: 100, close: 110, volume: 1 })));
    const rates = ratesAt(Array.from({ length: 60 }, () => 0.001));
    const held = trade(ESide.LONG, 0, 24);
    const paid = (exitPrice: number): number => applyFunding({ trades: [{ ...held, exitPrice }], totalReturnPct: 0 }, mk(daily, rates, 48), 1_000).paid;
    expect(paid(110)).toBeCloseTo(48, 9);
    expect(paid(100)).toBeCloseTo(24, 9);
  });

  it('starts from the return of the engine, and compounds', () => {
    const trades = [trade(ESide.LONG, 0, 1, 50), trade(ESide.LONG, 1, 2, 0)];
    const result = { trades, totalReturnPct: 50 };
    expect(applyFunding(result, mk(flat, ratesAt([0, 0, 0])), 1_000)).toEqual({ paid: 0, totalReturnPct: 50 });
    const after = applyFunding(result, mk(flat, ratesAt([0, 0, 0.1])), 1_000);
    expect(after.paid).toBeCloseTo(150, 9);
    expect(after.totalReturnPct).toBeCloseTo(35, 9);
  });

  it('no trade, no funding', () => {
    expect(applyFunding({ trades: [], totalReturnPct: 0 }, mk(flat, ratesAt([0.5, 0.5])), 1_000)).toEqual({ paid: 0, totalReturnPct: 0 });
  });

  it('never leaves less than nothing', () => {
    const after = applyFunding({ trades: [trade(ESide.LONG, 0, 2, -90)], totalReturnPct: -90 }, mk(flat, ratesAt([0, 0.1, 0.1])), 1_000);
    expect(after.totalReturnPct).toBe(-100);
    expect(after.paid).toBeCloseTo(100, 9); // all that was left
    const ruined = applyFunding({ trades: [trade(ESide.SHORT, 0, 2, -120)], totalReturnPct: -120 }, mk(flat, ratesAt([0, 0, 0])), 1_000);
    expect(ruined.totalReturnPct).toBe(-120);
  });
});

describe('missingFundingProblem', () => {
  const days = (n: number): number => n * 24 * HOUR;
  const everyEightHours = (from: number, to: number): IFundingRate[] => {
    const rates: IFundingRate[] = [];
    for (let time = from; time <= to; time += 8 * HOUR) rates.push({ time, rate: 0 });
    return rates;
  };

  it('accepts the first weeks of Hyperliquid, paid every 8 hours', () => {
    expect(missingFundingProblem(everyEightHours(0, days(10)), 0, days(10))).toBeNull();
  });

  it.each([
    ['nothing at all', []],
    ['a history that starts later', everyEightHours(days(3), days(10))],
    ['a hole', [...everyEightHours(0, days(3)), ...everyEightHours(days(6), days(10))]],
    ['a history that stops earlier', everyEightHours(0, days(7))],
  ])('refuses %s: a sum with a hole would look like a small cost', (_case, rates) => {
    expect(missingFundingProblem(rates, 0, days(10))).toMatch(/no funding history/);
  });

  it('refuses nothing at all on a short window too, and a hole of a few hours', () => {
    expect(missingFundingProblem([], 0, 3 * HOUR)).toMatch(/no funding history/);
    expect(missingFundingProblem([], 900, 1_800)).toBeNull(); // no payment was due
    expect(missingFundingProblem([...ratesAt([0, 0, 0]), { time: 20 * HOUR, rate: 0 }], 0, 21 * HOUR)).toMatch(/no funding history/);
  });

  it('accepts a coin listed at the end of its first day', () => {
    expect(missingFundingProblem(everyEightHours(24 * HOUR, days(3)), 0, days(3))).toBeNull();
  });
});
