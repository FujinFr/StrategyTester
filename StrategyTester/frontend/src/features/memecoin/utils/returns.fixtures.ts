// Shared by the stories and the tests of the returns.
import type { ReturnsDto } from '../types';

export const RETURNS: ReturnsDto = {
  computedAt: '2027-01-01T10:00:00.000Z', since: '2026-12-25T10:00:00.000Z',
  rows: [
    { status: 'paper_eligible', horizonSecs: 60, measured: 48, graduated: 2, missing: 0, rose: 30, doubled: 3, medianReturnBps: 620 },
    { status: 'paper_eligible', horizonSecs: 300, measured: 40, graduated: 7, missing: 3, rose: 22, doubled: 5, medianReturnBps: 310 },
    { status: 'rejected', horizonSecs: 60, measured: 9_100, graduated: 0, missing: 210, rose: 1_900, doubled: 12, medianReturnBps: -450 },
    { status: 'rejected', horizonSecs: 300, measured: 8_950, graduated: 0, missing: 360, rose: 890, doubled: 21, medianReturnBps: -1_850 },
    { status: 'rejected', horizonSecs: 3_600, measured: 0, graduated: 0, missing: 4, rose: 0, doubled: 0, medianReturnBps: null },
  ],
};
