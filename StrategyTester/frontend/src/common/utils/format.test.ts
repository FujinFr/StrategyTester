import { describe, expect, it } from 'vitest';
import { formatNumber, formatPercent, formatUtc } from './format';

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

  it('formatUtc: UTC whatever the machine zone', () => {
    expect(formatUtc(Date.UTC(2020, 0, 1, 23, 30))).toBe('01/01/2020 23:30');
  });
});
