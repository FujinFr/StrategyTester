import { describe, expect, it } from 'vitest';
import type { ReturnRowDto } from '../types';
import { formatChange, outOfMeasured, readVerdicts, returnsByStatus } from './returns';
import { RETURNS } from './returns.fixtures';

const row = (status: ReturnRowDto['status'], medianReturnBps: number | null, measured = 100): ReturnRowDto => ({
  status, horizonSecs: 300, measured, graduated: 1, missing: 0, rose: 0, doubled: 0, medianReturnBps,
});

describe('returns', () => {
  it('groups by verdict, the most promising first, without inventing a verdict', () => {
    const grouped = returnsByStatus(RETURNS.rows);
    expect(grouped.map(({ status }) => status)).toEqual(['paper_eligible', 'rejected']);
    expect(grouped[0]?.byHorizon[300]?.measured).toBe(40);
    expect(grouped[0]?.byHorizon[86_400]).toBeUndefined();
  });

  it('signs a change, and nothing measured is not 0', () => {
    expect([620, -450, 0, null].map(formatChange)).toEqual(['+6.20%', '-4.50%', '0.00%', '—']);
    expect(outOfMeasured(0, row('rejected', null, 0))).toBe('—');
    expect(outOfMeasured(1_900, row('rejected', -450, 9_100))).toBe('1,900 of 9,100');
  });

  it.each([
    ['Approved tokens do better', 310, -1_850],
    ['Approved tokens fall less', -200, -1_850],
    ['The filters do not help', -2_000, -1_850],
    ['The filters do not help', -1_850, -1_850],
  ])('%s', (label, approved, rejected) => {
    expect(readVerdicts([row('paper_eligible', approved), row('rejected', rejected)]).label).toBe(label);
  });

  it('concludes nothing from too few tokens, or from one side', () => {
    const rejected = row('rejected', -450);
    for (const rows of [[], [rejected], [rejected, row('paper_eligible', 900, 29)], [rejected, row('paper_eligible', null, 0)]]) {
      expect(readVerdicts(rows).label).toBe('Too early to tell');
    }
  });
});
