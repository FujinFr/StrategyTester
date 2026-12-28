// Pure helpers of the verdicts: labels, measures as text, minimum score ⇄ URL.
import { formatNumber, formatPercent, NOT_A_NUMBER } from '@/common/utils/format';
import type { AssessmentMeasuresDto, ConfidenceLevel } from '../types';
import { formatSol } from './amounts';

export const OPPORTUNITIES_PATH = '/memecoin/opportunities';

/** The choices of the minimum score filter; undefined = every scored token. */
export const MIN_SCORES = ['50', '65', '80'] as const;
export type MinScore = (typeof MIN_SCORES)[number];

export const MIN_SCORE_LABELS: Record<MinScore, string> = { 50: '50 et plus', 65: '65 et plus', 80: '80 et plus' };

export const CONFIDENCE_LABELS: Record<ConfidenceLevel, string> = {
  low: 'Confiance faible',
  medium: 'Confiance moyenne',
  high: 'Confiance élevée',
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
    { label: 'SOL dans la courbe', value: solOrDash(measures.realSolLamports) },
    { label: 'Volume (5 min)', value: solOrDash(measures.volumeLamports) },
    { label: 'Échanges (5 min)', value: countOrDash(measures.trades) },
    { label: 'Acheteurs distincts (5 min)', value: countOrDash(measures.distinctBuyers) },
    { label: 'Vendeurs distincts (5 min)', value: countOrDash(measures.distinctSellers) },
    { label: 'Part du créateur', value: formatBps(measures.creatorShareBps) },
    { label: 'Déjà vendu par le créateur', value: formatBps(measures.creatorSoldBps) },
    { label: 'Acheté dès les premiers blocs', value: formatBps(measures.earlyBuyShareBps) },
    { label: 'Part des 10 plus gros', value: formatBps(measures.top10ShareBps) },
    { label: 'Volume en allers-retours', value: formatBps(measures.roundTripShareBps) },
  ];
}

function solOrDash(lamports: string | null): string {
  return lamports == null ? NOT_A_NUMBER : formatSol(lamports);
}

/** 1234 → "1 234"; not measured → "—". */
export function countOrDash(count: number | null): string {
  return count == null ? NOT_A_NUMBER : formatNumber(count, 0);
}
