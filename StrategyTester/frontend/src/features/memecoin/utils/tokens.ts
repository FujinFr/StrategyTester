// Pure helpers of the tokens pages: status filter ⇄ URL, page merging, chart series, address display.
import type { UTCTimestamp } from 'lightweight-charts';
import { HttpError } from '@/common/api/http';
import type { BadgeProps, TimeSeriesPoint } from '@/common/components';
import { priceInLamports, SOL_DECIMALS } from './amounts';
import { OPPORTUNITIES_PATH, parseMinScore, type MinScore } from './assessment';
import { parseMetaWindow } from './metas';
import { isNotFound, mergePages } from './pages';
import { TOKEN_STATUSES, type CurveSnapshotDto, type MetaWindow, type TokenDetailDto, type TokenDto, type TokenStatus } from '../types';

/** Label of each status, shown by the badge and the filter. */
export const STATUS_LABELS: Record<TokenStatus, string> = {
  rejected: 'Rejected',
  quarantined: 'Quarantine',
  watched: 'Watched',
  paper_eligible: 'Paper eligible',
};

/** Quarantine = warn, NOT down: 'cannot tell' ≠ 'dangerous'. */
export const STATUS_TONES: Record<TokenStatus, BadgeProps['tone']> = {
  rejected: 'down',
  quarantined: 'warn',
  watched: 'neutral',
  paper_eligible: 'up',
};

/** The `status` search param as a TokenStatus; anything unknown (hand-edited URL) means "no filter". */
export function parseStatus(value: string | null): TokenStatus | undefined {
  return TOKEN_STATUSES.find((status) => status === value);
}

/** All the loaded pages as one list, a mint kept once (first occurrence) whatever the pages contain. */
export function mergeTokenPages(pages: ReadonlyArray<{ items: TokenDto[] }>): TokenDto[] {
  return mergePages(pages, (token) => token.mint);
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

/** Real SOL held by the curve over time (see `toSeries`). */
export function toSolReservesSeries(snapshots: readonly CurveSnapshotDto[]): TimeSeriesPoint[] {
  return toSeries(snapshots, (snapshot) => lamportsToSolNumber(snapshot.realSolReserves));
}

/** Price of one token over time, in lamports (see `toSeries`). */
export function toPriceSeries(snapshots: readonly CurveSnapshotDto[]): TimeSeriesPoint[] {
  return toSeries(snapshots, priceInLamports);
}

/** One value per snapshot, in chronological order whatever the order of the input (the history is served newest first). Times are whole seconds, strictly increasing (the chart needs it): when two snapshots fall in the same second, the most recent one wins, whatever their order in the array. */
function toSeries(snapshots: readonly CurveSnapshotDto[], valueOf: (snapshot: CurveSnapshotDto) => number): TimeSeriesPoint[] {
  const bySecond = new Map<number, { ms: number; value: number }>();
  for (const snapshot of snapshots) {
    const ms = Date.parse(snapshot.capturedAt);
    const value: number = valueOf(snapshot);
    if (Number.isNaN(ms) || Number.isNaN(value)) continue; // the chart rejects NaN
    const second = Math.floor(ms / 1000);
    if (ms > (bySecond.get(second)?.ms ?? -Infinity)) bySecond.set(second, { ms, value });
  }
  return [...bySecond.entries()]
    .sort(([a], [b]) => a - b)
    .map(([time, { value }]) => ({ time: time as UTCTimestamp, value }));
}

/** Change between the first and the last point, in percent; fewer than two points, or a first value of 0 → null. */
export function changePercent(points: readonly TimeSeriesPoint[]): number | null {
  if (points.length < 2 || points[0].value === 0) return null;
  return (points[points.length - 1].value / points[0].value - 1) * 100;
}

/** Same limit as the paper trading (`max_curve_age_secs`): past it, a curve state no longer gives a price. */
const MAX_SNAPSHOT_AGE_MS = 60_000;

/** Was the snapshot (or anything read at `capturedAt`) already too old at `nowMs`? An unreadable date is stale: never a fresh-looking unknown. */
export function isStale(capturedAt: string, nowMs: number, maxAgeMs: number = MAX_SNAPSHOT_AGE_MS): boolean {
  return !(nowMs - Date.parse(capturedAt) <= maxAgeMs);
}

export const LIVE_REFRESH_MS = 5_000;
export const IDLE_REFRESH_MS = 30_000;

/** How often a token page asks again: often while its curve moves (or it was just created), slowly afterwards, never stopping. */
export function refreshInterval(token: TokenDetailDto | undefined, nowMs: number): number {
  const lastNews: string | undefined = token?.latestSnapshot?.capturedAt ?? token?.createdAt;
  return lastNews !== undefined && !isStale(lastNews, nowMs) ? LIVE_REFRESH_MS : IDLE_REFRESH_MS;
}

/** The pace of the next request after `error`: an API that limits us says how long to stay quiet. */
export function waitAtLeast(error: unknown, intervalMs: number): number {
  const askedSeconds: number = error instanceof HttpError ? (error.retryAfterSeconds ?? 0) : 0;
  return Math.max(intervalMs, askedSeconds * 1000);
}

/** The pages answer 404 for an unknown mint and 400 for a string that is not an address: both mean "no such token". */
export function isTokenNotFound(error: unknown): boolean {
  return isNotFound(error);
}

export const TOKENS_PATH = '/memecoin';
/** The page of the watched wallets and their purchases, opened from the token list. */
export const MY_BUYS_PATH = `${TOKENS_PATH}/my-buys`;

export const METAS_PATH = `${TOKENS_PATH}/metas`;

/** The detail page of a token. */
export function tokenPath(mint: string): string {
  return `${TOKENS_PATH}/tokens/${encodeURIComponent(mint)}`;
}

/** What a list tells the detail page through the router state: which list the user came from, and its filter. */
export interface DetailLocationState {
  from?: 'opportunities' | 'my-buys' | 'metas';
  status?: TokenStatus;
  minScore?: MinScore;
  hours?: MetaWindow;
}

/** Where "back" goes: the list the user came from with its filter, or the bare token list for a direct visit or a state that is not ours. */
export function backLink(state: unknown): { path: string; label: string } {
  const { from, status, minScore, hours }: Record<string, unknown> = typeof state === 'object' && state !== null ? { ...state } : {};
  if (from === 'opportunities') {
    const known: MinScore | undefined = parseMinScore(textOrNull(minScore));
    return { path: known === undefined ? OPPORTUNITIES_PATH : `${OPPORTUNITIES_PATH}?minScore=${known}`, label: 'Back to the opportunities' };
  }
  if (from === 'metas') return { path: `${METAS_PATH}?hours=${parseMetaWindow(typeof hours === 'number' ? String(hours) : null)}`, label: 'Back to the metas' };
  if (from === 'my-buys') return { path: MY_BUYS_PATH, label: 'Back to my buys' };
  const known: TokenStatus | undefined = parseStatus(textOrNull(status));
  return { path: known === undefined ? TOKENS_PATH : `${TOKENS_PATH}?status=${known}`, label: 'Back to the tokens' };
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}
