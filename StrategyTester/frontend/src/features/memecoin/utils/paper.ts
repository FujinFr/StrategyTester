// Pure helpers of the paper-trading pages: labels, status filter ⇄ URL, exact signed SOL amounts.
import { formatSol } from './amounts';
import { mergePages } from './pages';
import { POSITION_STATUSES, type ExitReason, type PositionDto, type PositionStatus, type UnevaluableReason } from '../types';

export const POSITION_STATUS_LABELS: Record<PositionStatus, string> = {
  open: 'Ouverte',
  closed: 'Clôturée',
  unevaluable: 'Inévaluable',
};

export const EXIT_REASON_LABELS: Record<ExitReason, string> = {
  takeProfit: 'Take profit',
  stopLoss: 'Stop loss',
  maxDuration: 'Durée max',
  manual: 'Manuelle',
  unevaluable: 'Inévaluable',
};

export const UNEVALUABLE_REASON_LABELS: Record<UnevaluableReason, string> = {
  noCurve: 'aucun état de courbe connu',
  staleCurve: 'courbe trop ancienne',
  curveComplete: 'courbe terminée (token gradué)',
  unpriceable: 'prix incalculable sur la courbe',
  unsortedSnapshots: 'états de courbe mal ordonnés',
};

/** Why the position ended: "Take profit", "Inévaluable : courbe trop ancienne"; "—" while it is open. */
export function exitReasonText(position: Pick<PositionDto, 'exitReason' | 'unevaluableReason'>): string {
  if (position.exitReason === null) return '—';
  const label: string = EXIT_REASON_LABELS[position.exitReason];
  return position.unevaluableReason === null ? label : `${label} : ${UNEVALUABLE_REASON_LABELS[position.unevaluableReason]}`;
}

/** The `status` search param as a PositionStatus; anything unknown means "no filter". */
export function parsePositionStatus(value: string | null): PositionStatus | undefined {
  return POSITION_STATUSES.find((status) => status === value);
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

/** Sign of a signed lamport string (-1, 0, 1), for a StatTile tone; unreadable → 0. */
export function signOfLamports(lamports: string): number {
  if (!SIGNED_INTEGER.test(lamports)) return 0;
  const value = BigInt(lamports);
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
  status?: PositionStatus;
}

export const PORTFOLIO_PATH = '/memecoin/portfolio';
export const PERFORMANCE_PATH = '/memecoin/performance';

/** The portfolio URL "back" goes to: with the status filter the user came from, or the bare page for a direct visit or a foreign state. */
export function portfolioPath(state: unknown): string {
  const raw: unknown = typeof state === 'object' && state !== null ? (state as Partial<PositionLocationState>).status : undefined;
  const status: PositionStatus | undefined = parsePositionStatus(typeof raw === 'string' ? raw : null);
  return status === undefined ? PORTFOLIO_PATH : `${PORTFOLIO_PATH}?status=${status}`;
}

/** All the loaded pages as one list, a position kept once. */
export function mergePositionPages(pages: ReadonlyArray<{ items: PositionDto[] }>): PositionDto[] {
  return mergePages(pages, (position) => position.id);
}
