// Shared by the stories and the tests of the metas.
import type { MetasDto } from '../types';

export const METAS: MetasDto = {
  computedAt: '2027-01-01T10:00:00.000Z', hours: 24, tokens: 18_450,
  metas: [
    {
      word: 'frog', tokens: 41, creators: 37, judged: 12, pumped: 4,
      examples: [{ mint: 'Mint1', name: 'Sad Frog', symbol: 'SFROG' }, { mint: 'Mint2', name: 'Frog King', symbol: 'FROG' }],
    },
    { word: 'cat', tokens: 90, creators: 61, judged: 0, pumped: 0, examples: [{ mint: 'Mint3', name: 'Cat', symbol: 'CAT' }] },
  ],
};
