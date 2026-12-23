// SOL and token amounts: u64 decimal strings from the API (may exceed 2^53), shown exactly through BigInt.
import { formatFixedPoint, NOT_A_NUMBER } from '@/common/utils/format';
import type { CurveSnapshotDto } from '../types';

/** Decimals of SOL: 1 SOL = 10^9 lamports. The only place this number is written. */
export const SOL_DECIMALS = 9;
/** Pump.fun mints all have 6 decimals (smallest unit = 1e-6 token). */
const TOKEN_DECIMALS = 6;
/** Decimals kept of a price in SOL: a new token is worth about 0.00000003 SOL. */
const PRICE_DECIMALS = 15;
const LAMPORT_PRICE_DECIMALS = 6;

/** The two fields of a curve snapshot the price comes from. */
export type PriceReserves = Pick<CurveSnapshotDto, 'virtualSolReserves' | 'virtualTokenReserves'>;

/** 21300000 → "0,0213 SOL"; not a u64 → "—". */
export function formatSol(lamports: string, digits = 4): string {
  const amount: string = formatFixedPoint(lamports, SOL_DECIMALS, digits);
  return amount === NOT_A_NUMBER ? amount : `${amount} SOL`;
}

/** Price of one whole token in SOL, from the virtual reserves; exact up to 15 decimals, shown with 10. No price → "—". */
export function formatPrice(snapshot: PriceReserves): string {
  const price: bigint | null = scaledPrice(snapshot, PRICE_DECIMALS - SOL_DECIMALS);
  const amount: string = price === null ? NOT_A_NUMBER : formatFixedPoint(price.toString(), PRICE_DECIMALS, 10);
  return amount === NOT_A_NUMBER ? amount : `${amount} SOL`;
}

/** Price of one whole token in lamports, as a number: for a chart and a variation ONLY. No price → NaN. */
export function priceInLamports(snapshot: PriceReserves): number {
  const price: bigint | null = scaledPrice(snapshot, LAMPORT_PRICE_DECIMALS);
  return price === null ? NaN : Number(price) / 10 ** LAMPORT_PRICE_DECIMALS;
}

/** Token units a Pump.fun curve starts with for sale (793.1 M tokens); sold out, the token migrates. */
const INITIAL_REAL_TOKEN_UNITS = 793_100_000_000_000;

/** Share of the curve already sold, 0..1, for a progress bar ONLY; unreadable reserves → null. */
export function curveProgress({ realTokenReserves }: Pick<CurveSnapshotDto, 'realTokenReserves'>): number | null {
  if (!/^\d+$/.test(realTokenReserves)) return null;
  return Math.min(Math.max(1 - Number(realTokenReserves) / INITIAL_REAL_TOKEN_UNITS, 0), 1);
}

/** Lamports for one whole token × 10^`decimals`. Pump.fun prices on the VIRTUAL reserves; an empty or unreadable one gives no price, never 0. */
function scaledPrice({ virtualSolReserves, virtualTokenReserves }: PriceReserves, decimals: number): bigint | null {
  if (!/^\d+$/.test(virtualSolReserves) || !/^\d+$/.test(virtualTokenReserves)) return null;
  const units = BigInt(virtualTokenReserves);
  const lamports = BigInt(virtualSolReserves);
  if (units === 0n || lamports === 0n) return null;
  return (lamports * 10n ** BigInt(TOKEN_DECIMALS + decimals)) / units;
}

/** Token units (6 decimals) → "1 073 000 000,00"; not a u64 → "—". */
export function formatTokens(units: string, digits = 2): string {
  return formatFixedPoint(units, TOKEN_DECIMALS, digits);
}
