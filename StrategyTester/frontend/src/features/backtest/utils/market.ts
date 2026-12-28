// Market fields (shared by Voie A and Voie B) → MarketRequest, or one error per field. Pure.
// An empty field is an error, never a silent 0 (Number('') === 0).
import type { MarketFieldsValue, MarketRequest } from '../types';

export type MarketFieldErrors = Partial<Record<keyof MarketFieldsValue, string>>;
type Result<Request> = { ok: true; request: Request } | { ok: false; errors: MarketFieldErrors };
export type MarketResult = Result<MarketRequest>;
/** Everything but the coin. */
export type RunResult = Result<Omit<MarketRequest, 'coin'>>;

export function toMarketRequest(fields: MarketFieldsValue): MarketResult {
  const run: RunResult = toRunRequest(fields);
  const coin = fields.coin.trim();
  if (!coin) return { ok: false, errors: { ...(run.ok ? {} : run.errors), coin: 'Actif requis (ex. BTC).' } };
  return run.ok ? { ok: true, request: { coin, ...run.request } } : run;
}

/** The same without the coin, for a request that names several. */
export function toRunRequest(fields: Omit<MarketFieldsValue, 'coin'>): RunResult {
  const errors: MarketFieldErrors = {};

  const initialCapital = parseNumber(fields.initialCapital);
  if (!(Number.isFinite(initialCapital) && initialCapital > 0)) errors.initialCapital = 'Capital strictement positif requis.';

  const feeBps = parseNumber(fields.feeBps);
  if (!(Number.isFinite(feeBps) && feeBps >= 0)) errors.feeBps = 'Frais positifs ou nuls requis (en points de base).';

  const beginTime = parseUtcDay(fields.beginDate);
  const endTime = parseUtcDay(fields.endDate);
  if (Number.isNaN(beginTime)) errors.beginDate = 'Date de début invalide.';
  if (Number.isNaN(endTime)) errors.endDate = 'Date de fin invalide.';
  else if (beginTime >= endTime) errors.endDate = 'La fin doit être après le début.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, request: { interval: fields.interval, initialCapital, feeBps, beginTime, endTime } };
}

/** Default values: BTC, from the epoch to today in the user's zone (the backend clips to the history). */
export function defaultMarketFields(): MarketFieldsValue {
  return { coin: 'BTC', interval: '1d', beginDate: '1970-01-01', endDate: todayLocal(), initialCapital: '', feeBps: '' };
}

/** '' or blanks → NaN (unlike Number('') which gives 0). */
export function parseNumber(raw: string): number {
  const text = raw.trim();
  return text === '' ? NaN : Number(text);
}

/** "YYYY-MM-DD" → Unix seconds at 00:00 UTC; NaN if invalid (2023-02-31 included: no roll-over). */
function parseUtcDay(raw: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return NaN;
  const ms = Date.parse(`${raw}T00:00:00Z`);
  return new Date(ms).toISOString().slice(0, 10) === raw ? ms / 1000 : NaN;
}

/** Today in the user's zone, "YYYY-MM-DD" ("fr-CA" formats that way). */
function todayLocal(): string {
  return new Date().toLocaleDateString('fr-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });
}
