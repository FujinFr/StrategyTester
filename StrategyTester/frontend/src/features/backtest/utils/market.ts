// Market fields (shared by Voie A and Voie B) → MarketRequest, or one error per field. Pure.
// An empty field is an error, never a silent 0 (Number('') === 0).
import type { CandleInterval, MarketFieldsValue, MarketRequest } from '../types';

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

/** Default values: BTC, over the last 365 days: the backend refuses a window that starts before the history of the coin. */
export function defaultMarketFields(): MarketFieldsValue {
  return { coin: 'BTC', interval: '1d', beginDate: daysAgo(365), endDate: daysAgo(0), initialCapital: '10000', feeBps: '10' };
}

/** Hyperliquid keeps the last 5,000 candles of an interval: how many days that is, with a margin. */
const HISTORY_DAYS: Record<CandleInterval, number> = { '15m': 50, '1h': 200, '4h': 800, '1d': 4900 };

/** Another interval; the start moves forward when the exchange has no such candles that far back. */
export function withInterval(fields: MarketFieldsValue, interval: CandleInterval): MarketFieldsValue {
  const oldest: string = daysAgo(HISTORY_DAYS[interval]);
  return { ...fields, interval, beginDate: fields.beginDate < oldest ? oldest : fields.beginDate };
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

/** The user's own day, `days` earlier, as "YYYY-MM-DD". */
function daysAgo(days: number): string {
  const now = new Date();
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate() - days)).toISOString().slice(0, 10);
}
