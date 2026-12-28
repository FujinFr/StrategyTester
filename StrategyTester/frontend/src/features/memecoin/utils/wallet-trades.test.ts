import { describe, expect, it } from 'vitest';
import { PURCHASE, UNCLASSIFIED, UNKNOWN_TOKEN } from './wallet-trades.fixtures';
import { formatBought, formatPaid } from './wallet-trades';

describe('formatPaid', () => {
  it('writes SOL, dollars, or a dash', () => {
    expect(formatPaid(PURCHASE)).toBe('0,5000 SOL');
    expect(formatPaid(UNKNOWN_TOKEN)).toBe('25,00 $');
    expect(formatPaid(UNCLASSIFIED)).toBe('—');
    expect(formatPaid({ ...UNKNOWN_TOKEN, paidStableUnits: 'x' })).toBe('—');
  });
});

describe('formatBought', () => {
  it('follows the decimals of the token', () => {
    expect(formatBought({ ...PURCHASE, tokenAmount: '12345' })).toBe('0,01');
    expect(formatBought({ ...PURCHASE, tokenAmount: '12345', tokenDecimals: 2 })).toBe('123,45');
    expect(formatBought({ ...PURCHASE, tokenAmount: '7', tokenDecimals: 0 })).toBe('7');
    expect(formatBought(UNCLASSIFIED)).toBe('—');
  });
});
