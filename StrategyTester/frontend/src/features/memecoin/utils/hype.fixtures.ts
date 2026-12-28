// Shared by the stories and the tests of the market hype.
import type { HypeDto } from '../types';

export const HOT: HypeDto = {
  computedAt: '2026-12-28T10:00:00.000Z',
  score: 62,
  parts: [
    { measure: 'solPrice', points: 36, max: 40, ratioBps: 11_200, text: 'prix du SOL : 12 % au-dessus de sa moyenne' },
    { measure: 'creations', points: 26, max: 30, ratioBps: 13_700, text: 'tokens créés par heure : 37 % au-dessus de sa moyenne' },
    { measure: 'tokenVolume', points: 0, max: 30, ratioBps: null, text: "volume moyen d'un token : non mesuré" },
  ],
};

/** The worker just started: nothing to compare with yet. */
export const TOO_EARLY: HypeDto = {
  ...HOT,
  score: null,
  parts: [
    HOT.parts[0],
    { measure: 'creations', points: 0, max: 30, ratioBps: null, text: 'tokens créés par heure : historique trop court (3 sur 24)' },
    { measure: 'tokenVolume', points: 0, max: 30, ratioBps: null, text: "volume moyen d'un token : historique trop court (0 sur 24)" },
  ],
};
