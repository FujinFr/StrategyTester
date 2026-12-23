// SOL and token amounts: u64 decimal strings from the API (may exceed 2^53), shown exactly through BigInt.
import { formatFixedPoint, NOT_A_NUMBER } from '@/common/utils/format';

/** Decimals of SOL: 1 SOL = 10^9 lamports. The only place this number is written. */
export const SOL_DECIMALS = 9;
/** Pump.fun mints all have 6 decimals (smallest unit = 1e-6 token). */
const TOKEN_DECIMALS = 6;

/** 21300000 → "0,0213 SOL"; not a u64 → "—". */
export function formatSol(lamports: string, digits = 4): string {
  const amount: string = formatFixedPoint(lamports, SOL_DECIMALS, digits);
  return amount === NOT_A_NUMBER ? amount : `${amount} SOL`;
}

/** Token units (6 decimals) → "1 073 000 000,00"; not a u64 → "—". */
export function formatTokens(units: string, digits = 2): string {
  return formatFixedPoint(units, TOKEN_DECIMALS, digits);
}
