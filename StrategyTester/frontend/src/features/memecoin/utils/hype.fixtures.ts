// Shared by the stories and the tests of the market hype.
import type { HypeDto } from '../types';

export const HOT: HypeDto = {
  computedAt: '2026-12-28T10:00:00.000Z',
  score: 62,
  parts: [
    { measure: 'solPrice', points: 36, max: 40, ratioBps: 11_200, text: 'SOL price: 12% above its average' },
    { measure: 'creations', points: 26, max: 30, ratioBps: 13_700, text: 'tokens created per hour: 37% above its average' },
    { measure: 'tokenVolume', points: 0, max: 30, ratioBps: null, text: "average volume of a token: not measured" },
  ],
};

/** The worker just started: nothing to compare with yet. */
export const TOO_EARLY: HypeDto = {
  ...HOT,
  score: null,
  parts: [
    HOT.parts[0],
    { measure: 'creations', points: 0, max: 30, ratioBps: null, text: 'tokens created per hour: history too short (3 of 24)' },
    { measure: 'tokenVolume', points: 0, max: 30, ratioBps: null, text: "average volume of a token: history too short (0 of 24)" },
  ],
};
