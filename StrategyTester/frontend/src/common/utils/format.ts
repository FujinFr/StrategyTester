// Number / date formatting, native Intl (no dependency). Dates always in UTC, explicitly.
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

/** An ISO 8601 string from the API → "dd/MM/yyyy HH:mm" in UTC; unreadable → "—". */
export function formatIsoUtc(iso: string): string {
  return formatUtc(Date.parse(iso));
}

/** An ISO 8601 string → "dd/MM/yyyy HH:mm:ss" in UTC, when seconds matter (a simulated latency); unreadable → "—". */
export function formatIsoUtcSeconds(iso: string): string {
  return formatUtc(Date.parse(iso), 'dd/MM/yyyy HH:mm:ss');
}

/** Epoch ms → "dd/MM/yyyy HH:mm" (or `pattern`), in UTC whatever the machine zone; NaN (an unreadable date) → "—" instead of a render crash. */
export function formatUtc(ms: number, pattern = 'dd/MM/yyyy HH:mm'): string {
  if (!Number.isFinite(ms)) return NOT_A_NUMBER;
  return format(ms, pattern, { in: utc });
}
