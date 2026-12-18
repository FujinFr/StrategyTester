import { describe, expect, it } from 'vitest';
import { formatInstant, formatInstantSeconds, formatNumber, formatPercent, formatSol, formatTokens, formatUtc, SOL_DECIMALS } from './format';

// fr-FR uses narrow no-break spaces: normalise them for readable assertions
const plain = (s: string) => s.replace(/[\u202f\u00a0]/g, ' ');

describe('format', () => {
  it('formatPercent: fixed digits, French decimal comma', () => {
    expect(plain(formatPercent(39.98891))).toBe('39,99 %');
    expect(plain(formatPercent(-3.2, 1))).toBe('-3,2 %');
  });

  it('formatNumber: thousands separator', () => {
    expect(plain(formatNumber(13998.891))).toBe('13 998,89');
  });

  it('non-finite → em dash, never "NaN %"', () => {
    expect(formatPercent(NaN)).toBe('—');
    expect(formatNumber(Infinity)).toBe('—');
  });

  it('formatInstant: an API instant → the reader\'s zone, winter and summer (DST)', () => {
    expect(formatInstant('2026-12-01T10:15:00.000Z', 'Europe/Paris')).toBe('01/12/2026 11:15');
    expect(formatInstant('2026-07-01T10:15:00.000Z', 'Europe/Paris')).toBe('01/07/2026 12:15');
    expect(formatInstant('2026-12-01T10:15:00.000Z', 'America/New_York')).toBe('01/12/2026 05:15');
  });

  it('formatInstant: an offset in the input is the same instant; the day can change with the zone', () => {
    expect(formatInstant('2026-12-01T11:15:00+01:00', 'UTC')).toBe('01/12/2026 10:15');
    expect(formatInstant('2026-12-01T23:30:00.000Z', 'Europe/Paris')).toBe('02/12/2026 00:30');
  });

  it('formatInstant: no zone given = the machine\'s (vitest runs in Europe/Paris, see test/setup.ts), midnight is 00, not 24', () => {
    expect(formatInstant('2026-12-01T10:15:00.000Z')).toBe('01/12/2026 11:15');
    expect(formatInstant('2026-12-01T23:00:00.000Z')).toBe('02/12/2026 00:00');
  });

  it('formatInstantSeconds: adds the seconds; unreadable → "—"', () => {
    expect(formatInstantSeconds('2026-12-01T10:15:07.900Z', 'UTC')).toBe('01/12/2026 10:15:07');
    expect(formatInstantSeconds('nope')).toBe('—');
    expect(formatInstant('')).toBe('—');
  });

  it('formatUtc: an unreadable date is "—", not a RangeError', () => {
    expect(formatUtc(Date.parse('not a date'))).toBe('—');
  });

  it('formatUtc: UTC whatever the machine zone', () => {
    expect(formatUtc(Date.UTC(2020, 0, 1, 23, 30))).toBe('01/01/2020 23:30');
  });
});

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
