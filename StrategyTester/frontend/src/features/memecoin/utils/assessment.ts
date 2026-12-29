// Pure helpers of the verdicts: labels, measures as text, minimum score ⇄ URL.
import { formatNumber, formatPercent, NOT_A_NUMBER } from '@/common/utils/format';
import type { AssessmentMeasuresDto, ConfidenceLevel } from '../types';
import { formatSol } from './amounts';

export const OPPORTUNITIES_PATH = '/memecoin/opportunities';

/** The choices of the minimum score filter; undefined = every scored token. */
export const MIN_SCORES = ['50', '65', '80'] as const;
export type MinScore = (typeof MIN_SCORES)[number];

export const MIN_SCORE_LABELS: Record<MinScore, string> = { 50: '50 and above', 65: '65 and above', 80: '80 and above' };

export const CONFIDENCE_LABELS: Record<ConfidenceLevel, string> = {
  low: 'Low confidence',
  medium: 'Medium confidence',
  high: 'High confidence',
};

/** The search param as a known choice; anything else (hand-edited URL) means "no filter". */
export function parseMinScore(value: string | null): MinScore | undefined {
  return MIN_SCORES.find((score) => score === value);
}

/** 1250 → "12,50 %"; not measured → "—". */
export function formatBps(bps: number | null): string {
  return bps == null ? NOT_A_NUMBER : formatPercent(bps / 100);
}

/** Every measure of a verdict as label / value, in the order of its panel. */
export function measureRows(measures: AssessmentMeasuresDto): Array<{ label: string; value: string }> {
  return [
    { label: 'SOL in the curve', value: solOrDash(measures.realSolLamports) },
    { label: 'Volume (5 min)', value: solOrDash(measures.volumeLamports) },
    { label: 'Trades (5 min)', value: countOrDash(measures.trades) },
    { label: 'Distinct buyers (5 min)', value: countOrDash(measures.distinctBuyers) },
    { label: 'Distinct sellers (5 min)', value: countOrDash(measures.distinctSellers) },
    { label: 'Creator share', value: formatBps(measures.creatorShareBps) },
    { label: 'Already sold by the creator', value: formatBps(measures.creatorSoldBps) },
    { label: 'Bought in the first blocks', value: formatBps(measures.earlyBuyShareBps) },
    { label: 'Top 10 share', value: formatBps(measures.top10ShareBps) },
    { label: 'Round-trip volume', value: formatBps(measures.roundTripShareBps) },
  ];
}

function solOrDash(lamports: string | null): string {
  return lamports == null ? NOT_A_NUMBER : formatSol(lamports);
}

/** 1234 → "1 234"; not measured → "—". */
export function countOrDash(count: number | null): string {
  return count == null ? NOT_A_NUMBER : formatNumber(count, 0);
}
