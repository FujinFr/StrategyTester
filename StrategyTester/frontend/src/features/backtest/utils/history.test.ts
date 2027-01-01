import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BacktestReport, TestedStrategy } from '../types';
import { MAX_ENTRIES, historyKey, readHistory, toEntry, withEntry, writeHistory, type HistoryEntry } from './history';

const KEY = historyKey('u1');
const tested = (coin = 'BTC'): TestedStrategy => ({
  name: 'Mine',
  rule: { version: 1, long: { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'const', value: 1 } } },
  market: { coin, interval: '1d', initialCapital: 100, feeBps: 10, slippageBps: 0, beginTime: 0, endTime: 86_399 },
});
const metrics = { totalReturnPct: 5, cagrPct: 5, sharpe: 1, maxDDPct: 2, winRatePct: 50, profitFactor: 1, numTrades: 3 };
const report: BacktestReport = { metrics, equity: [], trades: [], buyAndHold: { metrics: { ...metrics, totalReturnPct: 9 }, equity: [] } };
const entry = (coin?: string): HistoryEntry => toEntry(report, tested(coin), new Date('2027-01-01T10:00:00Z'));

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('history', () => {
  it('keeps the headline figures and comes back the same, one list per user', () => {
    expect(entry()).toMatchObject({ ranAt: '2027-01-01T10:00:00.000Z', totalReturnPct: 5, holdingReturnPct: 9, maxDDPct: 2, numTrades: 3 });
    expect(writeHistory(KEY, [entry()])).toBe(true);
    expect(readHistory(KEY)).toEqual([entry()]);
    expect(readHistory(historyKey('u2'))).toEqual([]);
  });

  it('puts the newest first, replaces the same test, and stops growing', () => {
    expect(withEntry([entry('ETH'), entry('BTC')], entry('BTC')).map(({ tested: t }) => t.market.coin)).toEqual(['BTC', 'ETH']);
    const full = Array.from({ length: MAX_ENTRIES }, (_, i) => entry(`C${i}`));
    expect(withEntry(full, entry())).toHaveLength(MAX_ENTRIES);
  });

  it.each(['not json', '{}', 'null', '[null, 1, {"tested":{}}]'])('unusable storage %s: an empty list', (stored) => {
    localStorage.setItem(KEY, stored);
    expect(readHistory(KEY)).toEqual([]);
  });

  it.each<[string, (e: HistoryEntry) => unknown]>([
    ['a rule without "long"', (e) => ({ ...e, tested: { ...e.tested, rule: {} } })],
    ['an unknown interval', (e) => ({ ...e, tested: { ...e.tested, market: { ...e.tested.market, interval: '7m' } } })],
    ['an unreadable date', (e) => ({ ...e, ranAt: 'soon' })],
    ['a figure as text', (e) => ({ ...e, totalReturnPct: '5' })],
  ])('drops a line with %s, keeps the others', (_, broken) => {
    localStorage.setItem(KEY, JSON.stringify([broken(entry()), entry('ETH')]));
    expect(readHistory(KEY)).toEqual([entry('ETH')]);
  });

  it('a browser that refuses to store or read never throws', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(writeHistory(KEY, [entry()])).toBe(false);
    expect(readHistory(KEY)).toEqual([]);
  });
});
