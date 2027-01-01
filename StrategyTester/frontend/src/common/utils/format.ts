// Number / date formatting, native Intl. An instant is shown in the reader's zone (formatInstant); a fixed day in UTC (formatUtc).
// Docs: Intl.NumberFormat https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat
//       date-fns + @date-fns/utc ({ in: utc }) https://date-fns.org/docs/Getting-Started
import { format, formatDistanceStrict } from 'date-fns';
import { utc } from '@date-fns/utc';

/** What every formatter of this file shows for a value it cannot read. */
export const NOT_A_NUMBER = '—';

/** 1234.5 → "1,234.50"; -0.001 → "0.00", never "-0.00"; NaN/±Infinity → "—". */
export function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return NOT_A_NUMBER;
  const shown: number = Number(value.toFixed(digits)) === 0 ? 0 : value;
  return shown.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** 39.988 → "39.99%" (the value is already a percentage); NaN/±Infinity → "—". */
export function formatPercent(value: number, digits = 2): string {
  return Number.isFinite(value) ? `${formatNumber(value, digits)}%` : NOT_A_NUMBER;
}

/** Two decimals, more under 1: some assets trade far below a cent. 0.00001234 → "0.00001234"; NaN/±Infinity → "—". */
export function formatPrice(price: number): string {
  if (!Number.isFinite(price) || Math.abs(price) >= 1) return formatNumber(price);
  return price.toLocaleString('en-US', { maximumSignificantDigits: 4 });
}

const COMPACT_USD = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1, minimumFractionDigits: 0 });

/** 2825578 → "$2.8M"; NaN/±Infinity → "—". */
export function formatCompactUsd(value: number): string {
  return Number.isFinite(value) ? COMPACT_USD.format(value) : NOT_A_NUMBER;
}

const U64_MAX = 18446744073709551615n;

/**
 * A u64 (decimal string, 20 digits at most, ≤ 2^64 - 1) read as `raw / 10^decimals`, rounded half up to `digits`
 * decimals; anything else → "—". `digits` is brought into 0..decimals (NaN → 0). Never goes through `number`. A non-zero amount that rounds to zero shows "< 0.0001" instead of a false "0.0000".
 */
export function formatFixedPoint(raw: string, decimals: number, digits: number): string {
  if (!/^\d{1,20}$/.test(raw)) return NOT_A_NUMBER;
  const value = BigInt(raw);
  if (value > U64_MAX) return NOT_A_NUMBER;
  const shown = Number.isNaN(digits) ? 0 : Math.min(Math.max(Math.trunc(digits), 0), decimals);
  const dropped = 10n ** BigInt(decimals - shown);
  const rounded = (value + dropped / 2n) / dropped;
  const scale = 10n ** BigInt(shown);
  const whole = (rounded / scale).toLocaleString('en-US');
  const fraction = shown === 0 ? '' : `.${(rounded % scale).toString().padStart(shown, '0')}`;
  if (rounded === 0n && value > 0n) return `< ${shown === 0 ? '1' : `0.${'0'.repeat(shown - 1)}1`}`;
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
    formatter = new Intl.DateTimeFormat('en-GB', {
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

/** The units of date-fns, short: an age must fit a column on a phone. */
const SHORT_UNITS: Record<string, string> = { second: 's', minute: 'min', hour: 'h', day: 'd', month: 'mo', year: 'y' };

/** How long ago an instant was, read at `nowMs`: "38 s ago". An instant after `nowMs` (two clocks) is 0 seconds old; unreadable → "—". */
export function formatAge(iso: string, nowMs: number): string {
  const ms: number = Date.parse(iso);
  if (!Number.isFinite(ms)) return NOT_A_NUMBER;
  const [count, unit]: string[] = formatDistanceStrict(Math.min(ms, nowMs), nowMs, { roundingMethod: 'floor' }).split(' ');
  return `${count} ${SHORT_UNITS[unit.replace(/s$/, '')]} ago`;
}

/** Epoch ms → "dd/MM/yyyy HH:mm" (or `pattern`), in UTC whatever the machine zone; NaN (an unreadable date) → "—" instead of a render crash. */
export function formatUtc(ms: number, pattern = 'dd/MM/yyyy HH:mm'): string {
  if (!Number.isFinite(ms)) return NOT_A_NUMBER;
  return format(ms, pattern, { in: utc });
}

/** The UTC day of a Unix time in seconds, as the engine gives them. */
export function formatUtcDay(seconds: number): string {
  return formatUtc(seconds * 1000, 'dd/MM/yyyy');
}

/** "1 buyer", "1,240 buyers": a count and its noun, plural in -s. */
export function countOf(value: number, noun: string): string {
  return `${formatNumber(value, 0)} ${noun}${value === 1 ? '' : 's'}`;
}
