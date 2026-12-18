// Number / date formatting, native Intl. An instant is shown in the reader's zone (formatInstant); a fixed day in UTC (formatUtc).
// Docs: Intl.NumberFormat https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat
//       date-fns + @date-fns/utc ({ in: utc }) https://date-fns.org/docs/Getting-Started
import { format } from 'date-fns';
import { utc } from '@date-fns/utc';

const NOT_A_NUMBER = '—';

/** 1234.5 → "1 234,50" (fr-FR); NaN/±Infinity → "—". */
export function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return NOT_A_NUMBER;
  return value.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** 39.988 → "39,99 %" (the value is already a percentage); NaN/±Infinity → "—". */
export function formatPercent(value: number, digits = 2): string {
  return Number.isFinite(value) ? `${formatNumber(value, digits)} %` : NOT_A_NUMBER;
}

/** Decimals of SOL: 1 SOL = 10^9 lamports. The only place this number is written. */
export const SOL_DECIMALS = 9;
/** Pump.fun mints all have 6 decimals (smallest unit = 1e-6 token). */
const TOKEN_DECIMALS = 6;
const U64_MAX = 18446744073709551615n;

/** 21300000 → "0,0213 SOL". Lamports are a u64 decimal string (may exceed 2^53): exact, via BigInt. */
export function formatSol(lamports: string, digits = 4): string {
  const amount = formatFixedPoint(lamports, SOL_DECIMALS, digits);
  return amount === NOT_A_NUMBER ? amount : `${amount} SOL`;
}

/** Token units (u64 decimal string, 6 decimals) → "1 073 000 000,00". Exact, via BigInt. */
export function formatTokens(units: string, digits = 2): string {
  return formatFixedPoint(units, TOKEN_DECIMALS, digits);
}

/**
 * A u64 (decimal string, 20 digits at most, ≤ 2^64 - 1) read as `raw / 10^decimals`, rounded half up to `digits`
 * decimals, fr-FR; anything else → "—". `digits` is brought into 0..decimals (NaN → 0). Never goes through `number`. A non-zero amount that rounds to zero shows "< 0,0001" instead of a false "0,0000".
 */
function formatFixedPoint(raw: string, decimals: number, digits: number): string {
  if (!/^\d{1,20}$/.test(raw)) return NOT_A_NUMBER;
  const value = BigInt(raw);
  if (value > U64_MAX) return NOT_A_NUMBER;
  const shown = Number.isNaN(digits) ? 0 : Math.min(Math.max(Math.trunc(digits), 0), decimals);
  const dropped = 10n ** BigInt(decimals - shown);
  const rounded = (value + dropped / 2n) / dropped;
  const scale = 10n ** BigInt(shown);
  const whole = (rounded / scale).toLocaleString('fr-FR');
  const fraction = shown === 0 ? '' : `,${(rounded % scale).toString().padStart(shown, '0')}`;
  if (rounded === 0n && value > 0n) return `< ${shown === 0 ? '1' : `0,${'0'.repeat(shown - 1)}1`}`;
  return `${whole}${fraction}`;
}

/**
 * An instant from the API (ISO 8601) → "dd/MM/yyyy HH:mm" in the zone of the reader: the browser's, or `timeZone` (an IANA
 * name, for tests or a place's zone). For moments whose hour matters; a fixed day goes through `formatUtc`. Unreadable → "—".
 */
export function formatInstant(iso: string, timeZone?: string): string {
  return formatInZone(Date.parse(iso), false, timeZone);
}

/** Same as `formatInstant`, to the second ("dd/MM/yyyy HH:mm:ss"): a simulated latency must be visible. */
export function formatInstantSeconds(iso: string, timeZone?: string): string {
  return formatInZone(Date.parse(iso), true, timeZone);
}

const zoneFormatters = new Map<string, Intl.DateTimeFormat>();

/** One formatter per (zone, seconds) pair: building an Intl.DateTimeFormat per table cell is slow. */
function zoneFormatter(withSeconds: boolean, timeZone: string | undefined): Intl.DateTimeFormat {
  const cacheKey = `${timeZone ?? ''}|${withSeconds}`;
  let formatter: Intl.DateTimeFormat | undefined = zoneFormatters.get(cacheKey);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat('fr-FR', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
      second: withSeconds ? '2-digit' : undefined, hourCycle: 'h23',
    });
    zoneFormatters.set(cacheKey, formatter);
  }
  return formatter;
}

/** Built from `formatToParts`, not from the locale's own pattern: the output stays "dd/MM/yyyy HH:mm" on every engine. An invalid `timeZone` throws a RangeError (programmer error). */
function formatInZone(ms: number, withSeconds: boolean, timeZone: string | undefined): string {
  if (!Number.isFinite(ms)) return NOT_A_NUMBER;
  const part: Record<string, string> = {};
  for (const { type, value } of zoneFormatter(withSeconds, timeZone).formatToParts(ms)) part[type] = value;
  const hour: string = part.hour === '24' ? '00' : part.hour; // old engines write midnight as 24 under h23
  const time: string = `${hour}:${part.minute}${withSeconds ? `:${part.second}` : ''}`;
  return `${part.day}/${part.month}/${part.year} ${time}`;
}

/** Epoch ms → "dd/MM/yyyy HH:mm" (or `pattern`), in UTC whatever the machine zone; NaN (an unreadable date) → "—" instead of a render crash. */
export function formatUtc(ms: number, pattern = 'dd/MM/yyyy HH:mm'): string {
  if (!Number.isFinite(ms)) return NOT_A_NUMBER;
  return format(ms, pattern, { in: utc });
}
