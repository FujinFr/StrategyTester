// Form strings → BacktestRequest, or one error per field.
// An empty field is an error, never a silent 0 (Number('') === 0).
import type { BacktestRequest } from '../types';

export type BacktestFormValues = Record<keyof BacktestRequest, string>;
export type BacktestFormErrors = Partial<Record<keyof BacktestRequest, string>>;
export type BacktestFormResult =
  | { ok: true; request: BacktestRequest }
  | { ok: false; errors: BacktestFormErrors };

export function toBacktestRequest(values: BacktestFormValues): BacktestFormResult {
  const errors: BacktestFormErrors = {};
  const fail = (field: keyof BacktestRequest, message: string): void => { errors[field] = message; };

  const coin = values.coin.trim();
  if (!coin) fail('coin', 'Actif requis (ex. BTC).');

  const strategyId = parseNumber(values.strategyId);
  if (!Number.isInteger(strategyId) || strategyId < 0) fail('strategyId', 'Entier positif ou nul requis.');

  const initialCapital = parseNumber(values.initialCapital);
  if (!(Number.isFinite(initialCapital) && initialCapital > 0)) fail('initialCapital', 'Capital strictement positif requis.');

  const feeBps = parseNumber(values.feeBps);
  if (!(Number.isFinite(feeBps) && feeBps >= 0)) fail('feeBps', 'Frais positifs ou nuls requis (en points de base).');

  const params = parseParams(values.params);
  if (!params) fail('params', 'Liste de nombres requise (ex. 10, 30).');

  const beginTime = parseUtcDay(values.beginTime);
  const endTime = parseUtcDay(values.endTime);
  if (Number.isNaN(beginTime)) fail('beginTime', 'Date de début invalide.');
  if (Number.isNaN(endTime)) fail('endTime', 'Date de fin invalide.');
  else if (beginTime >= endTime) fail('endTime', 'La fin doit être après le début.');

  if (!params || Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, request: { coin, strategyId, params, initialCapital, feeBps, beginTime, endTime } };
}

/** '' or blanks → NaN (unlike Number('') which gives 0). */
function parseNumber(raw: string): number {
  const text = raw.trim();
  return text === '' ? NaN : Number(text);
}

/** "10, 30" or "10 30" → [10, 30]; null if empty or if any token is not a finite number. */
function parseParams(raw: string): number[] | null {
  const tokens = raw.split(/[\s,;]+/).filter(Boolean);
  const numbers = tokens.map(parseNumber);
  return numbers.length > 0 && numbers.every(Number.isFinite) ? numbers : null;
}

/** "YYYY-MM-DD" → Unix seconds at 00:00 UTC; NaN if invalid (2023-02-31 included: no roll-over). */
function parseUtcDay(raw: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return NaN;
  const ms = Date.parse(`${raw}T00:00:00Z`);
  return new Date(ms).toISOString().slice(0, 10) === raw ? ms / 1000 : NaN;
}
