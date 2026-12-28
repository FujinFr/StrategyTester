// Decimal128 → exact integer. The worker stores on-chain u64 amounts as Decimal128, but the JS driver's toString()
// writes `1E+3` for a positive exponent and `15.0` for trailing zeros, which `BigInt()` refuses (known bug NUM-12).
// The worker's write format is not fixed yet: this parser reads every finite form, so it holds whatever it decides.
import type { Types } from 'mongoose';

const U64_MAX = 18446744073709551615n;
/** A u64 has at most 20 digits: a larger exponent can only overflow, so it is refused before building 10^exponent. */
const U64_MAX_DIGITS: number = U64_MAX.toString().length;
/** sign, integer digits, optional fraction digits, optional exponent — every finite form Decimal128.toString() writes. */
const DECIMAL_TEXT = /^(-?)(\d+)(?:\.(\d+))?(?:E([+-]\d+))?$/;

/**
 * The exact u64 a Decimal128 holds, whatever its exponent; null when it is not an integer in [0, 2^64 − 1], or absent
 * (`lean()` and a raw worker write bypass the schema's `required`).
 */
export function decimalToU64(amount: Types.Decimal128 | null | undefined): bigint | null {
  if (amount == null) {
    return null;
  }
  const match: RegExpExecArray | null = DECIMAL_TEXT.exec(amount.toString());
  if (match === null) {
    return null; // NaN, Infinity
  }
  const [, sign, integerPart, fractionPart = '', exponentText = '0'] = match;
  const digits: string = (integerPart + fractionPart).replace(/^0+(?=\d)/, '');
  const exponent: number = Number(exponentText) - fractionPart.length;
  const value: bigint | null = scaleToInteger(digits, exponent);
  if (value === null || value > U64_MAX || (sign === '-' && value !== 0n)) {
    return null;
  }
  return value;
}

/** An amount for a response: plain digits when it is a u64, the stored text otherwise (shown as is, never rounded). */
export function decimalToString(amount: Types.Decimal128): string {
  const u64: bigint | null = decimalToU64(amount);
  return u64 === null ? amount.toString() : u64.toString();
}

/** The same, null for an absent amount (`lean()` applies no default). */
export function decimalToStringOrNull(amount: Types.Decimal128 | null | undefined): string | null {
  return amount == null ? null : decimalToString(amount);
}

/** digits × 10^exponent when that is an integer (a negative exponent may only drop zeros), null otherwise. */
function scaleToInteger(digits: string, exponent: number): bigint | null {
  if (exponent >= 0) {
    if (digits === '0') {
      return 0n;
    }
    if (digits.length + exponent > U64_MAX_DIGITS) {
      return null; // 10^exponent is never built for a value that can only overflow
    }
    return BigInt(digits) * 10n ** BigInt(exponent);
  }
  const kept: string = digits.slice(0, exponent);
  const dropped: string = digits.slice(exponent);
  if (!/^0*$/.test(dropped)) {
    return null;
  }
  return BigInt(kept === '' ? '0' : kept);
}
