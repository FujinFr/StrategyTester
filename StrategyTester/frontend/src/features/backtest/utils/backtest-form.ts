// Voie A form → BacktestRequest, or one error per field. Pure.
// The market part is validated by toMarketRequest (shared with Voie B); this adds the strategy.
import type { BacktestRequest, MarketFieldsValue } from '../types';
import { parseNumber, toMarketRequest, type MarketFieldErrors } from './market';

export interface BacktestFormValues {
  market: MarketFieldsValue;
  strategyId: string;
  params: string;
}
export type BacktestFormErrors = MarketFieldErrors & { strategyId?: string; params?: string };
export type BacktestFormResult =
  | { ok: true; request: BacktestRequest }
  | { ok: false; errors: BacktestFormErrors };

export function toBacktestRequest(values: BacktestFormValues): BacktestFormResult {
  const market = toMarketRequest(values.market);
  const errors: BacktestFormErrors = market.ok ? {} : { ...market.errors };

  const strategyId = parseNumber(values.strategyId);
  if (!Number.isInteger(strategyId) || strategyId < 0) errors.strategyId = 'Entier positif ou nul requis.';

  const params = parseParams(values.params);
  if (!params) errors.params = 'Liste de nombres requise (ex. 10, 30).';

  if (!market.ok || !params || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, request: { ...market.request, strategyId, params } };
}

/** "10, 30" or "10 30" → [10, 30]; null if empty or if any token is not a finite number. */
function parseParams(raw: string): number[] | null {
  const numbers = raw.split(/[\s,;]+/).filter(Boolean).map(parseNumber);
  return numbers.length > 0 && numbers.every(Number.isFinite) ? numbers : null;
}
