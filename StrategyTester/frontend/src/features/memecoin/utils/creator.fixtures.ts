// Shared by the stories and the tests of the creator panel.
import type { TokenCreatorDto } from '../types';

export const PROLIFIC: TokenCreatorDto = {
  creator: 'CREATOR1',
  knownTokens: 14,
  observedSince: '2026-12-01T08:00:00.000Z',
  reputation: {
    computedAt: '2026-12-28T10:00:00.000Z',
    parts: [
      { measure: 'rejected', value: 7_500, sample: 12, text: 'rejected by the filters: 75% (12 tokens analysed)' },
      { measure: 'averageScore', value: 61, sample: 3, text: 'average score: 61 out of 100 (3 tokens scored)' },
      { measure: 'earlySales', value: null, sample: 2, text: 'more than half sold back within minutes: not enough history (2 of 3 tokens)' },
    ],
  },
  xAccount: { handle: 'lamiscope', otherCreators: 3, otherTokens: 5 },
};

/** The first token the database sees from this creator. */
export const NEWCOMER: TokenCreatorDto = { ...PROLIFIC, knownTokens: 1, reputation: null, xAccount: null };
