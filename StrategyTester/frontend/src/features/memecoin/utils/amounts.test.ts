import { describe, expect, it } from 'vitest';
import { formatPrice, formatSol, formatTokens, priceInLamports, SOL_DECIMALS } from './amounts';

// fr-FR uses narrow no-break spaces: normalise them for readable assertions
const plain = (s: string) => s.replace(/[\u202f\u00a0]/g, ' ');

describe('formatSol / formatTokens (exact, through BigInt)', () => {
  it('formatSol: lamports → SOL with a decimal comma', () => {
    expect(plain(formatSol('21300000'))).toBe('0,0213 SOL');
    expect(plain(formatSol('30000000000'))).toBe('30,0000 SOL');
    expect(plain(formatSol('0'))).toBe('0,0000 SOL');
  });

  it('formatSol: u64 max loses nothing (a number would round it)', () => {
    expect(plain(formatSol('18446744073709551615', 9))).toBe('18 446 744 073,709551615 SOL');
  });

  it('formatSol: 2^53+1 lamports is not rounded to 2^53', () => {
    expect(plain(formatSol('9007199254740993', 9))).toBe('9 007 199,254740993 SOL');
  });

  it('rounds half up on the digits shown, carrying into the integer part', () => {
    expect(plain(formatSol('12345', 4))).toBe('< 0,0001 SOL');
    expect(plain(formatSol('50000', 4))).toBe('0,0001 SOL');
    expect(plain(formatSol('49999', 4))).toBe('< 0,0001 SOL');
    expect(plain(formatSol('999950000', 2))).toBe('1,00 SOL');
  });

  it('a non-zero amount below the precision is never shown as zero', () => {
    expect(plain(formatSol('1'))).toBe('< 0,0001 SOL');
    expect(plain(formatTokens('1'))).toBe('< 0,01');
    expect(plain(formatTokens('1', 0))).toBe('< 1');
  });

  it('formatTokens: 6 decimals, grouped thousands', () => {
    expect(plain(formatTokens('1073000000000000'))).toBe('1 073 000 000,00');
    expect(plain(formatTokens('18446744073709551615', 6))).toBe('18 446 744 073 709,551615');
    expect(plain(formatTokens('9007199254740993', 6))).toBe('9 007 199 254,740993');
  });

  it('u64 max is the last accepted value', () => {
    expect(plain(formatSol('18446744073709551615', 0))).toBe('18 446 744 074 SOL');
    expect(formatTokens('18446744073709551616')).toBe('—');
  });

  it('digits is brought into range instead of throwing (NaN → 0, fraction, negative, too large, ±Infinity)', () => {
    expect(plain(formatSol('1500000000', Number.NaN))).toBe('2 SOL');
    expect(plain(formatSol('1500000000', 1.9))).toBe('1,5 SOL');
    expect(plain(formatSol('1500000000', -3))).toBe('2 SOL');
    expect(plain(formatSol('1500000000', 99))).toBe('1,500000000 SOL');
    expect(plain(formatSol('1500000000', Infinity))).toBe('1,500000000 SOL');
    expect(plain(formatSol('1500000000', -Infinity))).toBe('2 SOL');
    expect(plain(formatTokens('1500000', Number.NaN))).toBe('2');
  });

  it('SOL_DECIMALS is the 9 of lamports', () => {
    expect(SOL_DECIMALS).toBe(9);
  });

  it('anything that is not a u64 decimal string → "—"', () => {
    for (const bad of ['', '-1', '1.5', '1e9', ' 5', 'abc', '0x10', '18446744073709551616', '99999999999999999999', '100000000000000000000', '000000000000000000001']) {
      expect([bad, formatSol(bad)]).toEqual([bad, '—']);
      expect([bad, formatTokens(bad)]).toEqual([bad, '—']);
    }
  });
});

describe('formatPrice / priceInLamports (virtual reserves)', () => {
  const reserves = (virtualSolReserves: string, virtualTokenReserves: string) => ({ virtualSolReserves, virtualTokenReserves });

  it('a new Pump.fun token: 30 SOL for 1 073 000 000 tokens', () => {
    expect(formatPrice(reserves('30000000000', '1073000000000000'))).toBe('0,0000000280 SOL');
    expect(priceInLamports(reserves('30000000000', '1073000000000000'))).toBeCloseTo(27.958993, 6);
  });

  it('an empty or unreadable reserve gives no price, never 0', () => {
    for (const bad of [reserves('0', '1'), reserves('1', '0'), reserves('-1', '1'), reserves('1', ''), reserves('1.5', '1')]) {
      expect(formatPrice(bad)).toBe('—');
      expect(priceInLamports(bad)).toBeNaN();
    }
  });
});
