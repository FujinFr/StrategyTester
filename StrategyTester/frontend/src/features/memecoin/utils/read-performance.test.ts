import { describe, expect, it } from 'vitest';
import type { PerformanceDto } from '../types';
import { readComparison, readPerformance } from './read-performance';

const LOSING: PerformanceDto = {
  computedAt: '2026-12-01T10:00:00.000Z', initialCapitalLamports: '10000000000', openPositions: 7, closedPositions: 240,
  graduatedPositions: 4, unpricedPositions: 11, unreadablePositions: 0, wins: 88, losses: 150, netPnlLamports: '-1250000000',
  winRateBps: 3666, expectancyLamports: '-5208333', profitFactorBps: 8200, maxDrawdownLamports: '1600000000', maxDrawdownBps: 1580,
  peakExposureLamports: '500000000', unresolvedLamports: '1500000000', isSampleTooSmall: false, minClosedPositions: 100,
};
const labels = (performance: PerformanceDto): string[] => readPerformance(performance).map(({ label }) => label);

describe('readPerformance', () => {
  it('says the result, the worst fall and what is not counted', () => {
    expect(readPerformance(LOSING)).toEqual([
      { tone: 'down', label: 'Loses money', text: '−1.2500 SOL over 240 closed positions, −0.0052 SOL each on average. 88 won, 150 lost.' },
      { tone: 'neutral', label: 'Worst fall', text: 'The closed positions took the capital down by up to 15.80% from a high, and by up to 1.6000 SOL.' },
      { tone: 'warn', label: 'Not counted', text: '15 positions (1.50 SOL) had no price at the sale: the real result may be better or worse.' },
    ]);
  });

  it('a gain is green', () => {
    expect(readPerformance({ ...LOSING, netPnlLamports: '1250000000' })[0]).toMatchObject({ tone: 'up', label: 'Makes money' });
  });

  it('draws no conclusion from too few positions: warned first, and no colour on the gain', () => {
    const readings = readPerformance({ ...LOSING, closedPositions: 1, netPnlLamports: '1250000000', isSampleTooSmall: true });
    expect(readings[0]).toMatchObject({ tone: 'warn', label: 'Too early to tell' });
    expect(readings[1]).toMatchObject({ tone: 'neutral', label: 'Makes money so far' });
    expect(readings[1].text).toContain('over 1 closed position,');
  });

  it('with nothing closed, says so and keeps what is not counted', () => {
    expect(labels({ ...LOSING, closedPositions: 0, isSampleTooSmall: true })).toEqual(['Nothing sold yet', 'Not counted']);
  });

  it('with every position priced, nothing is left out', () => {
    expect(labels({ ...LOSING, graduatedPositions: 0, unpricedPositions: 0 })).not.toContain('Not counted');
  });

  it('a capital that never fell is not a drop of 0%; a tiny fall is still a fall', () => {
    expect(readPerformance({ ...LOSING, maxDrawdownBps: 0, maxDrawdownLamports: '0' })[1].text).toBe('The capital never fell.');
    expect(readPerformance({ ...LOSING, maxDrawdownBps: 0, maxDrawdownLamports: '900' })[1].text).toMatch(/down by up to/);
  });
});

describe('readComparison', () => {
  const filtered = (expectancyLamports: string | null, isSampleTooSmall = false) => ({ ...LOSING, expectancyLamports, isSampleTooSmall });
  const baseline = { ...LOSING, expectancyLamports: '-5000000', isSampleTooSmall: false };

  it('tells a gain, a smaller loss and a worse result apart', () => {
    expect(readComparison(baseline, filtered('2000000'))).toMatchObject({ tone: 'up', label: 'The filters help', text: 'Filtered makes 0.0070 SOL more per position than buying everything.' });
    expect(readComparison(baseline, filtered('-2000000'))).toMatchObject({ tone: 'neutral', label: 'The filters lose less' });
    expect(readComparison(baseline, filtered('-9000000'))).toMatchObject({ tone: 'down', label: 'The filters do worse', text: 'Filtered makes 0.0040 SOL less per position than buying everything.' });
    expect(readComparison(baseline, filtered('-5000000'))).toMatchObject({ tone: 'neutral', label: 'No difference' });
  });

  it('concludes nothing from too few positions, or from none', () => {
    expect(readComparison(baseline, filtered('2000000', true))).toMatchObject({ tone: 'warn', label: 'Too early to tell' });
    expect(readComparison(baseline, filtered('1E+3'))).toMatchObject({ label: 'Not comparable yet' });
    expect(readComparison(baseline, filtered(null))).toMatchObject({ tone: 'neutral', label: 'Not comparable yet' });
  });
});
