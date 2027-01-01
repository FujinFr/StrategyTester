// What the price did after each verdict, in plain words. Pure, no React.
import type { Reading } from '@/common/components';
import { countOf, formatNumber, NOT_A_NUMBER } from '@/common/utils/format';
import { TOKEN_STATUSES, type ReturnHorizonSecs, type ReturnRowDto, type TokenStatus } from '../types';
import { formatBps } from './assessment';

export const HORIZON_LABELS: Record<ReturnHorizonSecs, string> = { 60: '1 min', 300: '5 min', 3_600: '1 h', 86_400: '24 h' };

/** The verdicts are compared 5 minutes later: about as long as the simulator holds a token. */
export const COMPARED_AT: ReturnHorizonSecs = 300;
/** Under this many prices on either side, a difference may be luck. */
const MIN_MEASURED = 30;

/** How a figure of this page is obtained. */
export const RETURN_RULES: readonly Reading[] = [
  { tone: 'neutral', label: 'Start', text: 'The price at the last verdict of the token, about three minutes after its creation.' },
  { tone: 'neutral', label: 'Typical change', text: 'The median: half of the tokens did better, half did worse. Before any fee, so a real trade earns less.' },
  { tone: 'warn', label: 'Graduated', text: 'The token filled its curve and trades elsewhere. Its price is not read there: these are often the winners, and the typical change leaves them out. A token that graduated before its last verdict is not followed.' },
  { tone: 'neutral', label: 'Missing', text: 'The price could not be read in time. It is never counted as a loss. Tokens without a known price at the verdict are not followed at all.' },
  { tone: 'neutral', label: 'Columns', text: 'The 24 h column has fewer tokens than the 1 min one: the latest verdicts are too recent for it.' },
];

/** All the horizons of one verdict. */
export interface StatusReturns {
  status: TokenStatus;
  byHorizon: Partial<Record<ReturnHorizonSecs, ReturnRowDto>>;
}

/** One entry per verdict that has figures, the most promising verdict first. */
export function returnsByStatus(rows: readonly ReturnRowDto[]): StatusReturns[] {
  return [...TOKEN_STATUSES].reverse().flatMap((status) => {
    const own: ReturnRowDto[] = rows.filter((row) => row.status === status);
    return own.length === 0 ? [] : [{ status, byHorizon: Object.fromEntries(own.map((row) => [row.horizonSecs, row])) }];
  });
}

/** 620 → "+6.20%": the sign is always there, colour is never the only cue. */
export function formatChange(bps: number | null): string {
  return bps !== null && bps > 0 ? `+${formatBps(bps)}` : formatBps(bps);
}

/** "22 of 40"; "—" when nothing was measured, which is not 0. */
export function outOfMeasured(count: number, { measured }: ReturnRowDto): string {
  return measured === 0 ? NOT_A_NUMBER : `${formatNumber(count, 0)} of ${formatNumber(measured, 0)}`;
}

/** Whether the filters tell good tokens from bad ones. */
export function readVerdicts(rows: readonly ReturnRowDto[]): Reading {
  const at = (status: TokenStatus) => rows.find((row) => row.status === status && row.horizonSecs === COMPARED_AT);
  const approved: ReturnRowDto | undefined = at('paper_eligible');
  const rejected: ReturnRowDto | undefined = at('rejected');
  const fewest: number = Math.min(approved?.measured ?? 0, rejected?.measured ?? 0);
  if (!approved || !rejected || approved.medianReturnBps === null || rejected.medianReturnBps === null || fewest < MIN_MEASURED) {
    return {
      tone: 'neutral', label: 'Too early to tell',
      text: `At least ${MIN_MEASURED} approved and ${MIN_MEASURED} rejected tokens are needed, with a price ${HORIZON_LABELS[COMPARED_AT]} later.`,
    };
  }
  const gap: number = approved.medianReturnBps - rejected.medianReturnBps;
  const text = `${HORIZON_LABELS[COMPARED_AT]} later, the typical approved token is at ${formatChange(approved.medianReturnBps)}, the typical rejected one at ${formatChange(rejected.medianReturnBps)}. ${countOf(approved.graduated, 'approved token')} graduated and ${approved.graduated === 1 ? 'is' : 'are'} not in this figure.`;
  if (gap <= 0) return { tone: 'down', label: 'The filters do not help', text };
  // better than the rejected ones may still be a loss
  const isLosing: boolean = approved.medianReturnBps <= 0;
  return { tone: isLosing ? 'neutral' : 'up', label: isLosing ? 'Approved tokens fall less' : 'Approved tokens do better', text };
}
