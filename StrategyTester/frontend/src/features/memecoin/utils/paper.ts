// Pure helpers of the paper-trading pages: labels, status filter ⇄ URL, exact signed SOL amounts.
import { queryString } from '@/common/api/query-string';
import { formatSol } from './amounts';
import { mergePages } from './pages';
import { PAPER_STRATEGIES, POSITION_STATUSES, type ExitReason, type PaperStrategy, type PositionDto, type PositionStatus, type UnevaluableReason } from '../types';

export const PAPER_STRATEGY_LABELS: Record<PaperStrategy, string> = {
  baseline: 'Buy everything',
  filtered: 'Filtered',
};

export const POSITION_STATUS_LABELS: Record<PositionStatus, string> = {
  open: 'Open',
  closed: 'Closed',
  unevaluable: 'Not valued',
};

export const EXIT_REASON_LABELS: Record<ExitReason, string> = {
  takeProfit: 'Take profit',
  stopLoss: 'Stop loss',
  maxDuration: 'Max duration',
  manual: 'Manual',
  unevaluable: 'Not valued',
};

export const UNEVALUABLE_REASON_LABELS: Record<UnevaluableReason, string> = {
  noCurve: 'no known state of the curve',
  staleCurve: 'curve data too old',
  curveComplete: 'curve complete (graduated token)',
  unpriceable: 'price cannot be computed on the curve',
  unsortedSnapshots: 'curve states out of order',
};

/** Why the position ended: "Take profit", "Not valued: curve data too old"; "—" while it is open. */
export function exitReasonText(position: Pick<PositionDto, 'exitReason' | 'unevaluableReason'>): string {
  if (position.exitReason === null) return '—';
  const label: string = EXIT_REASON_LABELS[position.exitReason];
  return position.unevaluableReason === null ? label : `${label}: ${UNEVALUABLE_REASON_LABELS[position.unevaluableReason]}`;
}

/** The `status` search param as a PositionStatus; anything unknown means "no filter". */
export function parsePositionStatus(value: string | null): PositionStatus | undefined {
  return POSITION_STATUSES.find((status) => status === value);
}

/** The `strategy` search param; undefined for anything unknown. */
export function parsePaperStrategy(value: string | null): PaperStrategy | undefined {
  return PAPER_STRATEGIES.find((strategy) => strategy === value);
}

/** A lamport amount as the API sends it (u64 decimal string) and a signed one (a PnL). */
const AMOUNT = /^\d{1,20}$/;
const SIGNED_INTEGER = /^-?\d{1,20}$/;

/** "-21300000" → "−0,0213 SOL", "5" → "+< 0,0001 SOL", "0" → "0,0000 SOL". Exact (BigInt); unreadable → "—". */
export function formatSignedSol(lamports: string, digits = 4): string {
  if (!SIGNED_INTEGER.test(lamports)) return '—';
  const negative = lamports.startsWith('-');
  const magnitude = negative ? lamports.slice(1) : lamports;
  const text: string = formatSol(magnitude, digits);
  if (text === '—' || BigInt(magnitude) === 0n) return text;
  return `${negative ? '−' : '+'}${text}`;
}

/** A signed lamport string as an exact integer; null when unreadable (BigInt would throw). */
export function parseSignedLamports(lamports: string): bigint | null {
  return SIGNED_INTEGER.test(lamports) ? BigInt(lamports) : null;
}

/** Sign of a signed lamport string (-1, 0, 1), for a StatTile tone; unreadable → 0. */
export function signOfLamports(lamports: string): number {
  const value: bigint = parseSignedLamports(lamports) ?? 0n;
  return value > 0n ? 1 : value < 0n ? -1 : 0;
}

/** Realised PnL of a position (exit − entry, exact, signed string); null while it has no exit. */
export function positionPnl(position: Pick<PositionDto, 'entrySolLamports' | 'exitSolLamports'>): string | null {
  const { entrySolLamports: entry, exitSolLamports: exit } = position;
  if (exit === null || !AMOUNT.test(entry) || !AMOUNT.test(exit)) return null;
  return (BigInt(exit) - BigInt(entry)).toString();
}

/** What the portfolio page tells the detail page through the router state: the filter of the list the user came from. */
export interface PositionLocationState {
  strategy?: PaperStrategy;
  status?: PositionStatus;
}

export const PORTFOLIO_PATH = '/memecoin/portfolio';

/** The portfolio URL "back" goes to: with the strategy and the status the user came from, or the bare page for a direct visit or a foreign state. */
export function portfolioPath(state: unknown): string {
  const from: Record<string, unknown> = typeof state === 'object' && state !== null ? { ...state } : {};
  const query: string = queryString({
    strategy: parsePaperStrategy(textOf(from.strategy)), status: parsePositionStatus(textOf(from.status)),
  });
  return `${PORTFOLIO_PATH}${query}`;
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** All the loaded pages as one list, a position kept once. */
export function mergePositionPages(pages: ReadonlyArray<{ items: PositionDto[] }>): PositionDto[] {
  return mergePages(pages, (position) => position.id);
}
