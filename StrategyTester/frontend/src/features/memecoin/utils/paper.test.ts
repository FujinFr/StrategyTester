import { describe, expect, it } from 'vitest';
import { formatSignedSol, mergePositionPages, parsePositionStatus, portfolioPath, positionPnl, signOfLamports } from './paper';
import type { PositionDto } from '../types';

const position = (id: string): PositionDto => ({
  id, mint: 'M', strategy: 'baseline', status: 'closed', openedAt: '2026-12-01T00:00:00.000Z', closedAt: null, entrySolLamports: '100000000',
  tokensQty: '1', exitSolLamports: null, exitReason: null, unevaluableReason: null, decisionReasons: [],
});

describe('paper utils', () => {
  it('parsePositionStatus: known statuses only, anything else = no filter', () => {
    expect(parsePositionStatus('unevaluable')).toBe('unevaluable');
    expect(parsePositionStatus('rejected')).toBeUndefined();
    expect(parsePositionStatus(null)).toBeUndefined();
  });

  it('formatSignedSol: explicit sign, exact, zero unsigned, garbage → —', () => {
    expect(formatSignedSol('-21300000')).toBe('−0.0213 SOL');
    expect(formatSignedSol('1500000000')).toBe('+1.5000 SOL');
    expect(formatSignedSol('5')).toBe('+< 0.0001 SOL');
    expect(formatSignedSol('0')).toBe('0.0000 SOL');
    expect(formatSignedSol('-0')).toBe('0.0000 SOL');
    expect(formatSignedSol('1e3')).toBe('—');
    expect(formatSignedSol('--1')).toBe('—');
  });

  it('formatSignedSol: beyond 2^53 stays exact (never through number)', () => {
    expect(formatSignedSol('-18446744073709551615', 9)).toBe('−18,446,744,073.709551615 SOL');
  });

  it('signOfLamports: -1 / 0 / 1, unreadable → 0', () => {
    expect(signOfLamports('-3')).toBe(-1);
    expect(signOfLamports('0')).toBe(0);
    expect(signOfLamports('42')).toBe(1);
    expect(signOfLamports('abc')).toBe(0);
  });

  it('positionPnl: exit − entry exactly, null without an exit or with a bad amount', () => {
    expect(positionPnl({ entrySolLamports: '100000000', exitSolLamports: '78000000' })).toBe('-22000000');
    expect(positionPnl({ entrySolLamports: '9007199254740993', exitSolLamports: '9007199254740995' })).toBe('2');
    expect(positionPnl({ entrySolLamports: '100', exitSolLamports: null })).toBeNull();
    expect(positionPnl({ entrySolLamports: '1.5', exitSolLamports: '2' })).toBeNull();
  });

  it('mergePositionPages: an id kept once, first occurrence', () => {
    const first = position('a');
    const merged = mergePositionPages([{ items: [first, position('b')] }, { items: [{ ...first, mint: 'other' }, position('c')] }]);
    expect(merged.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(merged[0]?.mint).toBe('M');
  });

  it('portfolioPath: the filter the user came from, else the bare page', () => {
    expect(portfolioPath({ status: 'closed' })).toBe('/memecoin/portfolio?status=closed');
    expect(portfolioPath({ strategy: 'filtered', status: 'closed' })).toBe('/memecoin/portfolio?strategy=filtered&status=closed');
    expect(portfolioPath({ strategy: 'filtered' })).toBe('/memecoin/portfolio?strategy=filtered');
    expect(portfolioPath({ strategy: 3, status: 'bogus' })).toBe('/memecoin/portfolio');
    expect(portfolioPath(null)).toBe('/memecoin/portfolio');
    expect(portfolioPath('closed')).toBe('/memecoin/portfolio');
  });
});
