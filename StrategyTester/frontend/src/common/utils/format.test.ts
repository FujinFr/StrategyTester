import { describe, expect, it } from 'vitest';
import { countOf, formatAge, formatCompactUsd, formatFixedPoint, formatInstant, formatInstantSeconds, formatNumber, formatPercent, formatPrice, formatUtc } from './format';

const plain = (s: string) => s.replace(/[\u202f\u00a0]/g, ' ');

describe('format', () => {
  it('formatPercent: fixed digits, decimal point', () => {
    expect(plain(formatPercent(39.98891))).toBe('39.99%');
    expect(plain(formatPercent(-3.2, 1))).toBe('-3.2%');
  });

  it('formatNumber: thousands separator', () => {
    expect(plain(formatNumber(13998.891))).toBe('13,998.89');
  });

  it('formatNumber: what rounds to zero has no sign', () => {
    expect(formatNumber(-0.001)).toBe('0.00');
    expect(formatNumber(-0.01)).toBe('-0.01');
  });

  it('formatCompactUsd: one decimal at most', () => {
    expect([2_825_578, 5e6, 940, NaN].map(formatCompactUsd)).toEqual(['$2.8M', '$5M', '$940', '—']);
  });

  it('formatPrice: two decimals, four digits under 1', () => {
    expect([64_250.126, 1, 0.5, 0.00001234, 0, NaN].map(formatPrice)).toEqual(['64,250.13', '1.00', '0.5', '0.00001234', '0', '—']);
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

describe('formatFixedPoint', () => {
  it('reads a u64 string as raw / 10^decimals, whatever the unit', () => {
    expect(plain(formatFixedPoint('123456', 2, 2))).toBe('1,234.56');
    expect(plain(formatFixedPoint('1234', 0, 2))).toBe('1,234');
    expect(plain(formatFixedPoint('4', 1, 0))).toBe('< 1');
    expect(formatFixedPoint('-1', 2, 2)).toBe('—');
  });
});

describe('formatAge', () => {
  const now = Date.parse('2026-12-01T10:15:42.900Z');
  it.each([
    ['2026-12-01T10:15:00.000Z', '42 s ago'],
    ['2026-12-01T10:13:43.000Z', '1 min ago'],
    ['2026-12-01T08:15:00.000Z', '2 h ago'],
    ['2026-11-28T10:15:00.000Z', '3 d ago'],
    ['2026-12-01T10:16:30.000Z', '0 s ago'],
    ['soon', '—'],
  ])('%s → %s', (iso, shown) => expect(formatAge(iso, now)).toBe(shown));
});

describe('countOf', () => {
  it('writes the plural except for one', () => {
    expect([0, 1, 1240].map((value) => countOf(value, 'buyer'))).toEqual(['0 buyers', '1 buyer', '1,240 buyers']);
  });
});
