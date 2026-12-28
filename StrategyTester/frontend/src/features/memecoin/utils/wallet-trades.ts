// Pure helpers of the purchases of the watched wallets.
import { formatFixedPoint, NOT_A_NUMBER } from '@/common/utils/format';
import type { WalletTradeDto } from '../types';
import { formatSol } from './amounts';

/** USDC and USDT both have 6 decimals. */
const STABLE_DECIMALS = 6;

/** "0,5000 SOL" or "25,00 $"; nothing known → "—". */
export function formatPaid({ paidLamports, paidStableUnits }: WalletTradeDto): string {
  if (paidLamports !== null) return formatSol(paidLamports);
  if (paidStableUnits === null) return NOT_A_NUMBER;
  const dollars: string = formatFixedPoint(paidStableUnits, STABLE_DECIMALS, 2);
  return dollars === NOT_A_NUMBER ? dollars : `${dollars} $`;
}

/** Tokens received, with the decimals of that token; nothing known → "—". */
export function formatBought({ tokenAmount, tokenDecimals }: WalletTradeDto): string {
  return tokenAmount === null || tokenDecimals === null ? NOT_A_NUMBER : formatFixedPoint(tokenAmount, tokenDecimals, 2);
}
