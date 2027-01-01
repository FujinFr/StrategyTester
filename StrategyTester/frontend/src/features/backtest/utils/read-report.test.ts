import { describe, expect, it } from 'vitest';
import type { BacktestResponse, MetricsDto, TradeDto } from '../types';
import { describeTested, readReport, reportTitle } from './read-report';

const metrics = (over: Partial<MetricsDto> = {}): MetricsDto => (
  { totalReturnPct: 20, cagrPct: 20, sharpe: 1, maxDDPct: 10, winRatePct: 50, profitFactor: 1, numTrades: 1, ...over }
);
const trade = (returnPct: number): TradeDto => ({ side: 'LONG', entryTime: 0, entryPrice: 1, exitTime: 86_400, exitPrice: 1, returnPct });
const equity = [{ time: 0, equity: 10_000 }, { time: 86_400, equity: 12_000 }];
const report = (over: Partial<BacktestResponse> = {}): BacktestResponse => ({ metrics: metrics(), equity, trades: [trade(20)], ...over });
const labels = (result: BacktestResponse) => readReport(result).map(({ label }) => label);

describe('readReport', () => {
  it('says when the gain comes from one trade, and when there are too few of them', () => {
    expect(labels(report())).toEqual(['Worst drop: 10%', 'Hangs on one trade', 'Too few trades']);
    expect(labels(report({ trades: [trade(10), trade(9.09)] }))).toContain('Holds without its best trade');
  });

  it('compares with holding, a tie being no better', () => {
    const holding = (totalReturnPct: number) => ({ metrics: metrics({ totalReturnPct }), equity });
    expect(labels(report({ buyAndHold: holding(5) }))[0]).toBe('Better than holding');
    expect(labels(report({ buyAndHold: holding(20) }))[0]).toBe('No better than holding');
  });

  it('puts the drop in money, its tone following its depth', () => {
    const drop = (maxDDPct: number) => readReport(report({ metrics: metrics({ maxDDPct }) }))[0]!;
    expect(drop(34)).toMatchObject({ tone: 'down', text: expect.stringContaining('had become 660.') });
    expect([drop(20).tone, drop(5).tone]).toEqual(['warn', 'up']);
  });

  it('judges luck from 20 trades', () => {
    expect(labels(report({ trades: Array.from({ length: 20 }, () => trade(1)) }))).toContain('Rarely loses when redrawn');
    expect(labels(report({ trades: Array.from({ length: 20 }, (_, i) => trade(i % 2 ? 10 : -9.5)) }))).toContain('Luck may explain it');
  });

  it('a loss is not blamed on its best trade', () => {
    expect(labels(report({ metrics: metrics({ totalReturnPct: -5 }) })).join()).not.toMatch(/one trade/);
  });

  it('skips the figures the engine could not compute (null in JSON)', () => {
    const unknown = metrics({ totalReturnPct: null as unknown as number, maxDDPct: null as unknown as number });
    expect(labels(report({ metrics: unknown, buyAndHold: { metrics: metrics(), equity } }))).toEqual(['Too few trades']);
  });

  it('without a trade, says so and nothing else', () => {
    const none = report({ trades: [], metrics: metrics({ numTrades: 0 }) });
    expect(labels(none)).toEqual(['Nothing to judge']);
    expect(reportTitle(none)).toBe('The strategy never traded');
  });
});

it('titles the report with the money, and says what was tested', () => {
  expect(reportTitle(report())).toBe('10,000 became 12,000');
  const market = { coin: 'BTC', interval: '1d' as const, initialCapital: 10_000, feeBps: 10, slippageBps: 0, beginTime: Date.UTC(2026, 0, 1) / 1000, endTime: Date.UTC(2026, 11, 31, 23, 59, 59) / 1000 };
  expect(describeTested({ name: 'Calm uptrend', rule: { version: 1, long: { type: 'x' } }, market }))
    .toBe('Calm uptrend on BTC, 1d candles, 01/01/2026 to 31/12/2026, fees 10 bps.');
});
