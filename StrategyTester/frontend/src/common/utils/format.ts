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

/** Lamports (string from the API, may exceed 2^53) → "0.0213 SOL". */
export function formatSol(lamports: string): string {
  void lamports;
  throw new Error('TODO formatSol');
}

/** Epoch ms → "dd/MM/yyyy HH:mm", in UTC whatever the machine zone. */
export function formatUtc(ms: number): string {
  return format(ms, 'dd/MM/yyyy HH:mm', { in: utc });
}
