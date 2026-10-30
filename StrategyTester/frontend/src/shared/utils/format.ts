// Number / date formatting, native Intl (no dependency). Dates always in UTC, explicitly.
// Docs: Intl.NumberFormat https://developer.mozilla.org/docs/Web/JavaScript/Reference/Global_Objects/Intl/NumberFormat
//       date-fns + @date-fns/utc ({ in: utc }) https://date-fns.org/docs/Getting-Started
import { format } from 'date-fns';
import { utc } from '@date-fns/utc';

export function formatPercent(value: number, digits = 2): string {
  void digits; void value;
  throw new Error('TODO formatPercent');
}

/** Lamports (string from the API, may exceed 2^53) → "0.0213 SOL". */
export function formatSol(lamports: string): string {
  void lamports;
  throw new Error('TODO formatSol');
}

export function formatUtc(ms: number): string {
  void [format, utc, ms];
  throw new Error('TODO formatUtc');
}
