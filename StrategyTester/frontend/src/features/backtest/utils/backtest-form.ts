// Voie A form → BacktestRequest, or one error per field. Pure.
// The market part is validated by toMarketRequest (shared with Voie B); this adds the strategy.
import type { BacktestRequest, MarketFieldsValue, Rule, RuleBacktestRequest, TestedStrategy } from '../types';
import { parseNumber, toMarketRequest, type MarketFieldErrors, type MarketResult } from './market';
import { crossoverRule, type Preset } from './preset-strategies';

/** The only predefined strategy of the engine (`strategy_id` in api.cpp): crossing of two moving averages. */
const SMA_CROSSOVER = 0;

export interface BacktestFormValues {
  market: MarketFieldsValue;
  /** Periods of the two averages, in candles. */
  fast: string;
  slow: string;
}
export type BacktestFormErrors = MarketFieldErrors & { fast?: string; slow?: string };
export type BacktestFormResult =
  | { ok: true; request: BacktestRequest }
  | { ok: false; errors: BacktestFormErrors };

export function toBacktestRequest(values: BacktestFormValues): BacktestFormResult {
  const market: MarketResult = toMarketRequest(values.market);
  const errors: BacktestFormErrors = market.ok ? {} : { ...market.errors };

  const fast: number = parseNumber(values.fast);
  const slow: number = parseNumber(values.slow);
  if (!isPeriod(fast)) errors.fast = PERIOD_ERROR;
  if (!isPeriod(slow)) errors.slow = PERIOD_ERROR;

  if (!market.ok || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, request: { ...market.request, strategyId: SMA_CROSSOVER, params: [fast, slow] } };
}

/** The request to send (by id for the crossover, else a rule), and what the report will say was tested. */
export interface PresetRun {
  request: BacktestRequest | RuleBacktestRequest;
  tested: TestedStrategy;
}
export type PresetRunResult = { ok: true; run: PresetRun } | { ok: false; errors: BacktestFormErrors };

/** The periods only count for the crossover: a wrong one left in a hidden field must not block another strategy. */
export function toPresetRun({ name, rule }: Preset, values: BacktestFormValues): PresetRunResult {
  if (rule !== null) {
    const market: MarketResult = toMarketRequest(values.market);
    if (!market.ok) return market;
    return { ok: true, run: { request: { ...market.request, ruleJson: JSON.stringify(rule) }, tested: { name, rule, market: market.request } } };
  }
  const result: BacktestFormResult = toBacktestRequest(values);
  if (!result.ok) return result;
  const market: MarketResult = toMarketRequest(values.market);
  if (!market.ok) return market;
  const crossover: Rule = crossoverRule(Number(values.fast), Number(values.slow));
  return { ok: true, run: { request: result.request, tested: { name: crossover.name ?? name, rule: crossover, market: market.request } } };
}

const PERIOD_ERROR = 'Whole number of candles, 1 at least.';

function isPeriod(value: number): boolean {
  return Number.isInteger(value) && value >= 1;
}
