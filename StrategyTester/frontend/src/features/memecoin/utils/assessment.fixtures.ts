// Shared by the stories and the tests of the verdicts.
import type { AssessmentDto } from '../types';

/** A verdict with a score, for the stories and the tests. */
export const SCORED: AssessmentDto = {
  evaluatedAt: '2026-12-24T10:03:10.000Z',
  isFinal: false,
  status: 'watched',
  reasons: ['share of the 10 largest holders: 28% (30% at most)'],
  score: {
    total: 60, uncappedTotal: 68, security: { points: 30, max: 35 }, exit: { points: 11, max: 20 }, activity: { points: 17, max: 25 },
    distribution: { points: 10, max: 20 }, positives: ['64 distinct buyers in 5 min'],
    risks: [{ text: 'the creator sold 60% of their tokens', isCritical: true }, { text: 'few sellers', isCritical: false }],
    missing: ['round-trip volume'], confidence: 'medium', coverageBps: 8_500,
  },
  measures: {
    realSolLamports: '12500000000', volumeLamports: '31000000000', trades: 140, distinctBuyers: 64, distinctSellers: 12,
    creatorShareBps: 250, creatorSoldBps: 6_000, earlyBuyShareBps: 900, top10ShareBps: 2_800, roundTripShareBps: null,
  },
};

/** The filters stopped the token: no score. */
export const REJECTED: AssessmentDto = {
  ...SCORED, isFinal: true, status: 'rejected', reasons: ['creator share: 30% (10% at most)'], score: null,
};
