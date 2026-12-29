// Voie A form → BacktestRequest, or one error per field. Pure.
// The market part is validated by toMarketRequest (shared with Voie B); this adds the strategy.
import type { BacktestRequest, MarketFieldsValue } from '../types';
import { parseNumber, toMarketRequest, type MarketFieldErrors, type MarketResult } from './market';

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

const PERIOD_ERROR = 'Nombre entier de bougies, 1 au moins.';

function isPeriod(value: number): boolean {
  return Number.isInteger(value) && value >= 1;
}
