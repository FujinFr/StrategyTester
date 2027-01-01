// The backtests already run, kept by this browser: what was tested and the headline figures, never the curves.
// The report is computed again when reopened. Storage may be full, blocked or edited by hand: nothing here throws.
import { CANDLE_INTERVALS, type BacktestReport, type MarketRequest, type TestedStrategy } from '../types';
import { isObject, parseRuleText } from './rule-text';

export interface HistoryEntry {
  tested: TestedStrategy;
  /** ISO 8601, UTC. */
  ranAt: string;
  /** null: the engine could not compute it. */
  totalReturnPct: number | null;
  maxDDPct: number | null;
  holdingReturnPct: number | null;
  numTrades: number;
}

export const MAX_ENTRIES = 50;

/** One list per user: a browser may be shared. */
export function historyKey(userId: string): string {
  return `st.backtests.${userId}`;
}

export function toEntry(report: BacktestReport, tested: TestedStrategy, now: Date): HistoryEntry {
  const { metrics, buyAndHold } = report;
  return {
    tested,
    ranAt: now.toISOString(),
    totalReturnPct: metrics.totalReturnPct,
    maxDDPct: metrics.maxDDPct,
    holdingReturnPct: buyAndHold?.metrics.totalReturnPct ?? null,
    numTrades: metrics.numTrades,
  };
}

/** Newest first. The same strategy on the same market replaces its older line. */
export function withEntry(entries: readonly HistoryEntry[], entry: HistoryEntry): HistoryEntry[] {
  return [entry, ...entries.filter(({ tested }) => !isSameTest(tested, entry.tested))].slice(0, MAX_ENTRIES);
}

export function readHistory(key: string): HistoryEntry[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(stored) ? stored.filter(isEntry).slice(0, MAX_ENTRIES) : [];
  } catch {
    return [];
  }
}

/** False when the browser refused: private mode, or no room left. */
export function writeHistory(key: string, entries: readonly HistoryEntry[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(entries));
    return true;
  } catch {
    return false;
  }
}

export function clearHistory(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // storage is blocked: there was nothing to remove
  }
}

function isSameTest(a: TestedStrategy, b: TestedStrategy): boolean {
  return a.name === b.name && JSON.stringify(a.rule) === JSON.stringify(b.rule)
    && MARKET_FIELDS.every((field) => a.market[field] === b.market[field]);
}

const MARKET_NUMBERS = ['beginTime', 'endTime', 'initialCapital', 'feeBps', 'slippageBps'] as const satisfies readonly (keyof MarketRequest)[];
const MARKET_FIELDS = ['coin', 'interval', ...MARKET_NUMBERS] as const satisfies readonly (keyof MarketRequest)[];

function isEntry(value: unknown): value is HistoryEntry {
  if (!isObject(value) || !isObject(value.tested)) return false;
  const { name, rule, market } = value.tested;
  return typeof name === 'string' && isMarket(market) && parseRuleText(JSON.stringify(rule) ?? '').ok
    && typeof value.ranAt === 'string' && !Number.isNaN(Date.parse(value.ranAt)) && typeof value.numTrades === 'number'
    && [value.totalReturnPct, value.maxDDPct, value.holdingReturnPct].every((figure) => figure === null || typeof figure === 'number');
}

function isMarket(value: unknown): boolean {
  return isObject(value) && typeof value.coin === 'string' && CANDLE_INTERVALS.some((interval) => interval === value.interval)
    && MARKET_NUMBERS.every((field) => Number.isFinite(value[field]));
}
