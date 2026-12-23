import { describe, expect, it } from 'vitest';
import { curveProgress } from './amounts';
import { formatBps, measureRows, parseMinScore } from './assessment';
import { SCORED } from './assessment.fixtures';

const plain = (text: string) => text.replace(/[\u202f\u00a0]/g, ' ');

describe('verdict helpers', () => {
  it('only a known choice of minimum score is a filter', () => {
    expect([parseMinScore('65'), parseMinScore('64'), parseMinScore(''), parseMinScore(null)]).toEqual(['65', undefined, undefined, undefined]);
  });

  it('a missing measure is a dash, a measured zero stays a zero', () => {
    expect([formatBps(null), plain(formatBps(0)), plain(formatBps(1_250))]).toEqual(['—', '0,00 %', '12,50 %']);
    const rows = measureRows({ ...SCORED.measures, trades: 0, volumeLamports: null });
    const valueOf = (label: string) => rows.find((row) => row.label === label)?.value;
    expect([valueOf('Échanges (5 min)'), valueOf('Volume (5 min)'), valueOf('Volume en allers-retours')]).toEqual(['0', '—', '—']);
  });
});

describe('curveProgress', () => {
  it.each([['793100000000000', 0], ['396550000000000', 0.5], ['0', 1], ['900000000000000', 0], ['x', null]])('%s → %s', (realTokenReserves, share) => {
    expect(curveProgress({ realTokenReserves })).toBe(share);
  });
});
