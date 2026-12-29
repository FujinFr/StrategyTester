import type { UTCTimestamp } from 'lightweight-charts';
import { describe, expect, it } from 'vitest';
import { HttpError } from '@/common/api/http';
import type { CurveSnapshotDto, TokenDetailDto, TokenDto } from '../types';
import {
  changePercent, isStale, isTokenNotFound, lamportsToSolNumber, backLink, mergeTokenPages, parseStatus, refreshInterval, shortAddress,
  toPriceSeries, toSolReservesSeries, waitAtLeast,
} from './tokens';

const token = (mint: string): TokenDto => ({ mint, name: mint, symbol: mint, creator: 'c', createdAt: '2026-12-01T00:00:00.000Z', status: 'watched' });
const snapshot = (capturedAt: string, realSolReserves: string): CurveSnapshotDto => ({
  capturedAt, realSolReserves, virtualSolReserves: '0', virtualTokenReserves: '0', realTokenReserves: '0', isCurveComplete: false,
});

describe('parseStatus', () => {
  it('knows the four statuses, anything else (or nothing) is "no filter"', () => {
    expect(parseStatus('quarantined')).toBe('quarantined');
    expect(parseStatus('paper_eligible')).toBe('paper_eligible');
    for (const bad of [null, '', 'QUARANTINED', 'all', 'constructor']) expect(parseStatus(bad)).toBeUndefined();
  });
});

describe('mergeTokenPages', () => {
  it('concatenates the pages in order and keeps a mint once', () => {
    const merged = mergeTokenPages([{ items: [token('A'), token('B')] }, { items: [token('B'), token('C')] }, { items: [] }]);
    expect(merged.map((t) => t.mint)).toEqual(['A', 'B', 'C']);
  });
});

describe('shortAddress', () => {
  it('keeps both ends of a long address, a short one untouched', () => {
    expect(shortAddress('So11111111111111111111111111111111111111112')).toBe('So11…1112');
    expect(shortAddress('short')).toBe('short');
  });
});

describe('lamportsToSolNumber', () => {
  it('reads the decimal text, small and large amounts', () => {
    expect(lamportsToSolNumber('0')).toBe(0);
    expect(lamportsToSolNumber('1')).toBe(0.000000001);
    expect(lamportsToSolNumber('21300000')).toBe(0.0213);
    expect(lamportsToSolNumber('30000000000')).toBe(30);
    expect(lamportsToSolNumber('85000000001')).toBe(85.000000001);
    expect(lamportsToSolNumber('1.5')).toBeNaN();
    expect(lamportsToSolNumber('')).toBeNaN();
  });
});

describe('toSolReservesSeries', () => {
  it('maps snapshots to (seconds, SOL), sorted, one point per second (the later wins)', () => {
    const points = toSolReservesSeries([
      snapshot('2026-12-01T00:00:02.000Z', '3000000000'),
      snapshot('2026-12-01T00:00:00.100Z', '1000000000'),
      snapshot('2026-12-01T00:00:00.900Z', '2000000000'), // same second as the previous one
    ]);
    const start = Date.UTC(2026, 11, 1) / 1000;
    expect(points).toEqual([{ time: start, value: 2 }, { time: start + 2, value: 3 }]);
  });

  it('two snapshots in the same second: the most recent wins, in either input order', () => {
    const early = snapshot('2026-12-01T00:00:00.100Z', '1000000000');
    const late = snapshot('2026-12-01T00:00:00.900Z', '2000000000');
    expect(toSolReservesSeries([early, late]).map((p) => p.value)).toEqual([2]);
    expect(toSolReservesSeries([late, early]).map((p) => p.value)).toEqual([2]);
  });

  it('puts a newest-first history (what the API serves with order=desc) back in chronological order', () => {
    const points = toSolReservesSeries([
      snapshot('2026-12-01T00:00:30.000Z', '3000000000'),
      snapshot('2026-12-01T00:00:20.000Z', '2000000000'),
      snapshot('2026-12-01T00:00:10.000Z', '1000000000'),
    ]);
    expect(points.map((p) => p.value)).toEqual([1, 2, 3]);
    expect(points.map((p) => p.time)).toEqual([...points.map((p) => p.time)].sort((a, b) => a - b));
  });

  it('skips a snapshot whose date cannot be read, and handles no snapshot', () => {
    expect(toSolReservesSeries([snapshot('not a date', '1')])).toEqual([]);
    expect(toSolReservesSeries([snapshot('2026-12-01T00:00:00.000Z', 'oops')])).toEqual([]);
    expect(toSolReservesSeries([])).toEqual([]);
  });
});

describe('isTokenNotFound', () => {
  it('404 and 400 (not an address) are "no such token"; other failures are not', () => {
    expect(isTokenNotFound(new HttpError(404, ''))).toBe(true);
    expect(isTokenNotFound(new HttpError(400, ''))).toBe(true);
    expect(isTokenNotFound(new HttpError(500, ''))).toBe(false);
    expect(isTokenNotFound(new HttpError(503, ''))).toBe(false);
    expect(isTokenNotFound(new Error('network'))).toBe(false);
  });
});

describe('backLink', () => {
  it('goes back to the list with the status filter it came from', () => {
    expect(backLink({ status: 'rejected' }).path).toBe('/memecoin?status=rejected');
    expect(backLink({ status: 'paper_eligible' }).path).toBe('/memecoin?status=paper_eligible');
    expect(backLink({}).path).toBe('/memecoin');
  });

  it('a detail opened directly (no state), or a state that is not ours, goes back to the bare list', () => {
    for (const state of [null, undefined, 'x', 42, {}, { status: 5 }, { listSearch: '?status=rejected' }]) {
      expect(backLink(state).path).toBe('/memecoin');
    }
  });

  it('an unknown status in the state is dropped, never copied into the URL', () => {
    for (const status of ['', 'nope', 'rejected&x=1', '<script>', '//evil.example']) {
      expect([status, backLink({ status }).path]).toEqual([status, '/memecoin']);
    }
  });
});

describe('backLink from the opportunities', () => {
  it('goes back there with the minimum score, an unknown one dropped', () => {
    expect(backLink({ from: 'opportunities', minScore: '65' })).toEqual({ path: '/memecoin/opportunities?minScore=65', label: 'Back to the opportunities' });
    expect(backLink({ from: 'opportunities', minScore: '65&x=1' }).path).toBe('/memecoin/opportunities');
    expect(backLink({ from: 'opportunities' }).path).toBe('/memecoin/opportunities');
  });
});

describe('price series and freshness', () => {
  const at = (capturedAt: string, virtualSolReserves: string): CurveSnapshotDto => ({
    capturedAt, virtualSolReserves, virtualTokenReserves: '1000000000000000', realSolReserves: '0', realTokenReserves: '0', isCurveComplete: false,
  });
  const point = (value: number) => ({ time: 0 as UTCTimestamp, value });

  it('prices one whole token in lamports, chronologically, skipping a curve without a price', () => {
    const series = toPriceSeries([at('2026-12-01T10:00:02.000Z', '45000000000'), at('2026-12-01T10:00:01.000Z', '0'), at('2026-12-01T10:00:00.000Z', '30000000000')]);
    expect(series.map((p) => p.value)).toEqual([30, 45]);
  });

  it('change between the ends; null when there is nothing to compare', () => {
    expect(changePercent([point(30), point(90), point(45)])).toBeCloseTo(50);
    expect(changePercent([point(30)])).toBeNull();
    expect(changePercent([])).toBeNull();
    expect(changePercent([point(0), point(1)])).toBeNull();
  });

  it('stale past 60 s, and always when the date is unreadable', () => {
    const read = Date.UTC(2026, 11, 1, 10, 0, 0);
    expect(isStale('2026-12-01T10:00:00.000Z', read + 60_000)).toBe(false);
    expect(isStale('2026-12-01T10:00:00.000Z', read + 60_001)).toBe(true);
    expect(isStale('not a date', read)).toBe(true);
  });

  it('waits as long as a rate-limited API asks, never less than the usual pace', () => {
    expect(waitAtLeast(new HttpError(429, '', 40), 5_000)).toBe(40_000);
    expect(waitAtLeast(new HttpError(429, '', 1), 5_000)).toBe(5_000);
    expect(waitAtLeast(null, 5_000)).toBe(5_000);
  });

  it('refreshes fast while the curve moves or the token is new, slowly otherwise', () => {
    const now = Date.UTC(2026, 11, 1, 10, 0, 30);
    const token = (createdAt: string, latestSnapshot: CurveSnapshotDto | null): TokenDetailDto => ({
      mint: 'M', name: 'n', symbol: 's', creator: 'c', status: 'watched', createdAt, latestSnapshot,
    });
    expect(refreshInterval(token('2026-12-01T10:00:00.000Z', null), now)).toBe(5_000);
    expect(refreshInterval(token('2026-12-01T09:00:00.000Z', at('2026-12-01T10:00:00.000Z', '1')), now)).toBe(5_000);
    expect(refreshInterval(token('2026-12-01T09:00:00.000Z', null), now)).toBe(30_000);
    expect(refreshInterval(undefined, now)).toBe(30_000);
  });
});
