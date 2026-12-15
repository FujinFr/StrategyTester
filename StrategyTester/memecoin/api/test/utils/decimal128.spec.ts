import { Types } from 'mongoose';
import { decimalToString, decimalToU64 } from '../../src/utils/decimal128';

const U64_MAX = 18446744073709551615n;
const dec = (text: string): Types.Decimal128 => Types.Decimal128.fromString(text);

describe('decimalToU64', () => {
  // Decimal128.toString() writes `1E+3` for a positive exponent and `15.0` for trailing zeros: BigInt() throws on both.
  it.each([
    ['1000', 1000n],
    ['1E+3', 1000n],
    ['1.000E+3', 1000n],
    ['150E-1', 15n],
    ['1.5E+1', 15n],
    ['0', 0n],
    ['-0', 0n],
    ['00012', 12n],
    ['18446744073709551615', U64_MAX],
    ['1.8446744073709551615E+19', U64_MAX],
    ['1E+19', 10000000000000000000n],
    ['1.00000000000000000000E+19', 10000000000000000000n],
    ['0E+3', 0n],
    ['0.000', 0n],
  ])('reads %s as %s, exactly', (text, expected) => {
    expect(decimalToU64(dec(text))).toBe(expected);
  });

  it.each([
    ['a fraction', '1.5'],
    ['a fraction in exponent form', '15E-1'],
    ['a negative amount', '-1'],
    ['an amount above u64', '18446744073709551616'],
    ['just above u64, exponent form', '1.8446744073709551616E+19'],
    ['10^20, exponent form (the overflow guard)', '1E+20'],
    ['a huge exponent', '1E+6144'],
    ['a tiny fraction', '1E-7'],
    ['-Infinity', '-Infinity'],
    ['NaN', 'NaN'],
    ['Infinity', 'Infinity'],
  ])('answers null for %s (%s): not a u64, never an invented value', (_label, text) => {
    expect(decimalToU64(dec(text))).toBeNull();
  });
});

describe('decimalToU64 on an absent amount', () => {
  it('answers null for null and undefined: lean() and a raw write bypass the schema\'s required', () => {
    expect(decimalToU64(null)).toBeNull();
    expect(decimalToU64(undefined)).toBeNull();
  });
});

describe('decimalToString', () => {
  it('writes an integer amount as plain digits, whatever its exponent', () => {
    expect(decimalToString(dec('1E+3'))).toBe('1000');
    expect(decimalToString(dec('150E-1'))).toBe('15');
    expect(decimalToString(dec(U64_MAX.toString()))).toBe('18446744073709551615');
  });

  it('keeps the stored text of a value that is not a u64: shown as is, never rounded', () => {
    expect(decimalToString(dec('1.5'))).toBe('1.5');
    expect(decimalToString(dec('-1'))).toBe('-1');
  });
});
