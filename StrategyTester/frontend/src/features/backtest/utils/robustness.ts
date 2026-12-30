// Does a rule survive a small change of its periods? One that only works with SMA 30, not 27 nor 33, was fitted to the past. Pure.
import type { MetricsDto, PortfolioResponse, Rule, RuleNode } from '../types';

/** Changes applied to every period of the rule, in %; 0 is the rule as written. */
const CHANGES_PCT = [-30, -20, -10, 0, 10, 20, 30];

export interface Variant {
  changePct: number;
  rule: Rule;
}

/** The rule with all its periods stretched together. Short periods round to the same value: each different rule is kept once, the original always. */
export function periodVariants(rule: Rule): Variant[] {
  const seen = new Set<string>([JSON.stringify(rule)]);
  return CHANGES_PCT.flatMap((changePct): Variant[] => {
    if (changePct === 0) return [{ changePct, rule }];
    const changed: Rule = scalePeriods(rule, 1 + changePct / 100);
    const text: string = JSON.stringify(changed);
    if (seen.has(text)) return [];
    seen.add(text);
    return [{ changePct, rule: changed }];
  });
}

function scalePeriods(rule: Rule, factor: number): Rule {
  return { ...rule, long: scaleNode(rule.long, factor), ...(rule.short && { short: scaleNode(rule.short, factor) }) };
}

function scaleNode(node: RuleNode, factor: number): RuleNode {
  const scaled = Object.entries(node).map(([key, value]) => [key, scaleParam(key, value, factor)]);
  return Object.fromEntries(scaled) as RuleNode;
}

function scaleParam(key: string, value: unknown, factor: number): unknown {
  if (Array.isArray(value)) return value.map((item) => scaleParam(key, item, factor));
  if (typeof value === 'object' && value !== null) return scaleNode(value as RuleNode, factor);
  return typeof value === 'number' && isPeriod(key) ? scalePeriod(value, factor) : value;
}

/** Names of the schema: period, fast_period, period1… and the lookback of rising / falling. A threshold (`value`) is never touched. */
function isPeriod(key: string): boolean {
  return /period\d?$/.test(key) || key === 'lookback';
}

/** Bounds of the schema: most indicators need 2 candles; a period of 1 has nothing to shrink or stretch.
 *  A few have tighter bounds (MACD slow_period ≥ 3): the engine refuses that variant alone, and the page says why. */
function scalePeriod(period: number, factor: number): number {
  return period < 2 ? period : Math.min(Math.max(Math.round(period * factor), 2), MAX_PERIOD);
}

const MAX_PERIOD = 5000;

export type VariantResult = Variant & PortfolioResponse['rules'][number];

export interface Robustness {
  /** Return of the rule as written; null when it could not be tested. */
  originalPct: number | null;
  /** Of the changed rules only: the original proves nothing about its neighbours. */
  tested: number;
  winning: number;
  worstPct: number | null;
  medianPct: number | null;
}

export function summarizeRobustness(results: VariantResult[]): Robustness {
  const original: MetricsDto | null = results.find(({ changePct }) => changePct === 0)?.metrics ?? null;
  const returns: number[] = results
    .flatMap(({ changePct, metrics }) => (changePct !== 0 && metrics ? [metrics.totalReturnPct] : []))
    .sort((a, b) => a - b);
  return {
    originalPct: original?.totalReturnPct ?? null,
    tested: returns.length,
    winning: returns.filter((value) => value > 0).length,
    worstPct: returns[0] ?? null,
    medianPct: median(returns),
  };
}

function median(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const middle: number = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}
