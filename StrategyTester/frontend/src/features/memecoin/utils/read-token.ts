// What the verdict on a token means, in plain words: the first thing its page says. Pure, no React.
// The colours follow the points the Rust core gave to each part of the score: no second opinion is formed here.
import { formatAge, formatNumber } from '@/common/utils/format';
import type { Reading } from '@/common/components';
import type { AssessmentDto, AssessmentMeasuresDto, ScoreDto, SubScoreDto, TokenStatus } from '../types';
import { formatSol } from './amounts';
import { formatBps } from './assessment';
import { STATUS_LABELS, STATUS_TONES } from './tokens';

/** What each status says of a token, and what it does not say. */
export const STATUS_MEANINGS: Record<TokenStatus, string> = {
  paper_eligible: 'It passes every filter with a margin. The simulator may buy it; nothing says that it will go up.',
  watched: 'It passes every filter, but at least one figure is close to its limit.',
  quarantined: 'Not cleared: figures are missing or too old, or the token can still be minted or frozen. Quarantine alone does not mean dangerous.',
  rejected: 'At least one filter stopped it.',
};

/** The four statuses, best first. */
export const STATUS_GUIDE: readonly Reading[] = (['paper_eligible', 'watched', 'quarantined', 'rejected'] as const)
  .map((status) => statusReading(status, STATUS_MEANINGS[status]));

/** From this share of its points a part of the score is good; under the second one it is bad. Choices, to be tuned on real tokens. */
const GOOD = 0.7;
const BAD = 0.4;

/** `nowMs`: the verdict is dated, its figures are those of that moment and not of now. */
export function readToken(assessment: AssessmentDto | null, nowMs: number): Reading[] {
  if (assessment === null) {
    return [{ tone: 'neutral', label: 'Not analysed', text: 'No verdict on this token. A new token gets its first one about 70 seconds after its launch.' }];
  }
  const { evaluatedAt, status, isFinal, score, measures }: AssessmentDto = assessment;
  const verdict: Reading = statusReading(status, `${STATUS_MEANINGS[status]} Judged ${formatAge(evaluatedAt, nowMs)}${isFinal ? '' : ', provisional: it will be judged again'}.`);
  return score === null ? [verdict] : [verdict, ...criticalRisks(score), ...readScore(score, measures)];
}

function statusReading(status: TokenStatus, text: string): Reading {
  return { tone: STATUS_TONES[status], label: STATUS_LABELS[status], text };
}

function criticalRisks({ risks }: ScoreDto): Reading[] {
  return risks.filter(({ isCritical }) => isCritical).map(({ text }) => ({ tone: 'down', label: 'Critical risk', text: `${capitalised(text)}.` }));
}

function readScore({ exit, activity, distribution }: ScoreDto, measures: AssessmentMeasuresDto): Reading[] {
  const { realSolLamports, distinctBuyers, distinctSellers, top10ShareBps, creatorShareBps }: AssessmentMeasuresDto = measures;
  return [
    realSolLamports === null
      ? unknown('Selling back', 'The SOL in the curve was not measured.')
      : graded(exit, ['Easy to sell back', 'Selling back may cost', 'Hard to sell back'],
        `The curve holds ${formatSol(realSolLamports, 2)}: sellers are paid out of it.`),
    distinctBuyers === null || distinctSellers === null
      ? unknown('Activity', 'The buyers and sellers were not counted.')
      : graded(activity, ['Traded a lot', 'Traded a little', 'Hardly traded'],
        `${count(distinctBuyers, 'buyer')} and ${count(distinctSellers, 'seller')} in 5 minutes.`),
    top10ShareBps === null
      ? unknown('Holders', 'The share of the largest holders was not measured.')
      : graded(distribution, ['Well spread', 'Partly concentrated', 'In few hands'],
        `The 10 largest holders have ${formatBps(top10ShareBps)}${creatorShareBps === null ? '' : `, the creator ${formatBps(creatorShareBps)}`}.`),
  ];
}

function unknown(subject: string, text: string): Reading {
  return { tone: 'warn', label: `${subject}: unknown`, text };
}

function graded({ points, max }: SubScoreDto, [good, middling, bad]: readonly [string, string, string], text: string): Reading {
  if (max === 0) return { tone: 'neutral', label: middling, text }; // this part is switched off in the score
  if (points >= max * GOOD) return { tone: 'up', label: good, text };
  return points < max * BAD ? { tone: 'down', label: bad, text } : { tone: 'warn', label: middling, text };
}

function count(value: number, noun: string): string {
  return `${formatNumber(value, 0)} ${noun}${value === 1 ? '' : 's'}`;
}

function capitalised(sentence: string): string {
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
