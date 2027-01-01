import { describe, expect, it } from 'vitest';
import type { EquityPoint, MetricsDto, TradeDto } from '../types';
import { returnsByYear, summarizeConsistency } from './consistency';

const at = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / 1000;
const curve = (...points: [string, number][]): EquityPoint[] => points.map(([day, equity]) => ({ time: at(day), equity }));
const trade = (entry: string, exit: string, returnPct: number): TradeDto =>
  ({ side: 'LONG', entryTime: at(entry), entryPrice: 1, exitTime: at(exit), exitPrice: 1, returnPct });
const metrics = (totalReturnPct: number): MetricsDto =>
  ({ totalReturnPct, cagrPct: 0, sharpe: 0, maxDDPct: 0, winRatePct: 0, profitFactor: 0, numTrades: 0 });
const summary = (equity: EquityPoint[], trades: TradeDto[] = [], total = 0) =>
  summarizeConsistency({ equity, trades, metrics: metrics(total) }, returnsByYear(equity));

describe('returnsByYear', () => {
  it('measures a month from the last point of the month before, the first one from the first point', () => {
    const [year] = returnsByYear(curve(['2025-01-10', 100], ['2025-01-31', 110], ['2025-02-01', 120], ['2025-02-28', 99]));
    expect(year!.year).toBe(2025);
    expect(year!.months[0]).toBeCloseTo(10);
    expect(year!.months[1]).toBeCloseTo(-10);
    expect(year!.months.slice(2)).toEqual(Array(10).fill(null));
    expect(year!.totalPct).toBeCloseTo(-1);
  });

  it('compounds to the total return across years', () => {
    const years = returnsByYear(curve(['2024-11-05', 100], ['2024-12-31', 130], ['2025-01-01', 90], ['2025-03-02', 156]));
    expect(years.map((y) => y.year)).toEqual([2024, 2025]);
    expect(years[1]!.totalPct).toBeCloseTo(20);
    const growth = years.flatMap((y) => y.months).reduce<number>((g, m) => g * (1 + (m ?? 0) / 100), 1);
    expect(growth).toBeCloseTo(1.56);
  });

  it('cuts months in UTC: the last second of January stays in January', () => {
    const [year] = returnsByYear([{ time: at('2025-01-01'), equity: 100 }, { time: at('2025-02-01') - 1, equity: 150 }]);
    expect(year!.months[0]).toBeCloseTo(50);
    expect(year!.months[1]).toBeNull();
  });

  it('gives no figure after an account at zero, and nothing for an empty curve', () => {
    const [year] = returnsByYear(curve(['2025-01-01', 100], ['2025-01-31', 0], ['2025-02-10', 5]));
    expect(year!.months.slice(0, 2)).toEqual([-100, null]);
    expect(returnsByYear([])).toEqual([]);
    expect(returnsByYear(curve(['2025-01-01', 100]))).toEqual([]);
  });
});

describe('summarizeConsistency', () => {
  it('counts winning months among those tested; a flat month is not a win', () => {
    const { winningMonths, testedMonths } = summary(curve(['2025-01-01', 100], ['2025-01-31', 110], ['2025-02-28', 110], ['2025-03-31', 90]));
    expect([winningMonths, testedMonths]).toEqual([1, 3]);
  });

  it('takes the best trade out of a compounded result', () => {
    // 1.5 × 0.8 = 1.2: without the +50 % trade, the 0.8 is left
    const trades = [trade('2025-01-01', '2025-01-02', 50), trade('2025-01-03', '2025-01-04', -20)];
    expect(summary(curve(['2025-01-01', 100], ['2025-01-04', 120]), trades, 20).withoutBestTradePct).toBeCloseTo(-20);
    expect(summary(curve(['2025-01-01', 100])).withoutBestTradePct).toBeNull();
  });

  it('gives the share of the period spent in a position', () => {
    const equity = curve(['2025-01-01', 100], ['2025-01-11', 100]);
    expect(summary(equity, [trade('2025-01-02', '2025-01-04', 1), trade('2025-01-05', '2025-01-06', 1)]).timeInMarketPct).toBeCloseTo(30);
    expect(summary(equity).timeInMarketPct).toBe(0);
    expect(summary(curve(['2025-01-01', 100])).timeInMarketPct).toBeNull();
  });

  it('measures the longest time below a high, until it is reached again or until the end', () => {
    expect(summary(curve(['2025-01-01', 100], ['2025-01-03', 90], ['2025-01-06', 100], ['2025-01-08', 95])).longestDrawdownDays).toBe(5);
    expect(summary(curve(['2025-01-01', 100], ['2025-01-02', 120], ['2025-01-03', 90], ['2025-01-20', 110])).longestDrawdownDays).toBe(18);
    expect(summary(curve(['2025-01-01', 100], ['2025-01-05', 100], ['2025-01-09', 130])).longestDrawdownDays).toBe(0);
    expect(summary([]).longestDrawdownDays).toBe(0);
  });
});
