// Pure helpers of the tokens pages: status filter ⇄ URL, page merging, chart series, address display.
import type { UTCTimestamp } from 'lightweight-charts';
import type { TimeSeriesPoint } from '@/common/components';
import { HttpError } from '@/common/api/http';
import { SOL_DECIMALS } from '@/common/utils/format';
import { TOKEN_STATUSES, type CurveSnapshotDto, type TokenDto, type TokenStatus } from '../types';

/** Label of each status, shown by the badge and the filter. */
export const STATUS_LABELS: Record<TokenStatus, string> = {
  rejected: 'Rejeté',
  quarantined: 'Quarantaine',
  watched: 'Surveillé',
  paper_eligible: 'Éligible paper',
};

/** The `status` search param as a TokenStatus; anything unknown (hand-edited URL) means "no filter". */
export function parseStatus(value: string | null): TokenStatus | undefined {
  return TOKEN_STATUSES.find((status) => status === value);
}

/** All the loaded pages as one list, a mint kept once (first occurrence) whatever the pages contain. */
export function mergeTokenPages(pages: ReadonlyArray<{ items: TokenDto[] }>): TokenDto[] {
  const byMint = new Map<string, TokenDto>();
  for (const page of pages) {
    for (const token of page.items) {
      if (!byMint.has(token.mint)) byMint.set(token.mint, token);
    }
  }
  return [...byMint.values()];
}

/** "So11…1112": the ends are enough to recognise an address; the full one stays in a title. */
export function shortAddress(address: string): string {
  return address.length <= 12 ? address : `${address.slice(0, 4)}…${address.slice(-4)}`;
}

/** Lamports (u64 string) → SOL as a number, for the chart ONLY: parsed from exact decimal text, no arithmetic on a number. */
export function lamportsToSolNumber(lamports: string): number {
  if (!/^\d+$/.test(lamports)) return NaN;
  const digits = lamports.padStart(SOL_DECIMALS + 1, '0');
  return Number(`${digits.slice(0, -SOL_DECIMALS)}.${digits.slice(-SOL_DECIMALS)}`);
}

/** Real SOL held by the curve over time. Times are whole seconds, strictly increasing (the chart needs it): when two snapshots fall in the same second, the last one of the array wins. */
export function toSolReservesSeries(snapshots: readonly CurveSnapshotDto[]): TimeSeriesPoint[] {
  const bySecond = new Map<number, number>();
  for (const snapshot of snapshots) {
    const ms = Date.parse(snapshot.capturedAt);
    const sol = lamportsToSolNumber(snapshot.realSolReserves);
    if (Number.isNaN(ms) || Number.isNaN(sol)) continue; // the chart rejects NaN
    bySecond.set(Math.floor(ms / 1000), sol);
  }
  return [...bySecond.entries()]
    .sort(([a], [b]) => a - b)
    .map(([time, value]) => ({ time: time as UTCTimestamp, value }));
}

/** The pages answer 404 for an unknown mint and 400 for a string that is not an address: both mean "no such token". */
export function isTokenNotFound(error: unknown): boolean {
  return error instanceof HttpError && (error.status === 404 || error.status === 400);
}
