// Shared by the stories and the tests of the purchases.
import type { WalletTradeDto } from '../types';

export const PURCHASE: WalletTradeDto = {
  id: '5f8f8c44b54764421b7156c3', wallet: 'Wa11etAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', signature: 'sig1', kind: 'buy', reason: null,
  mint: 'So11111111111111111111111111111111111111112', symbol: 'PEPE2', tokenAmount: '1234567890000', tokenDecimals: 6,
  paidLamports: '500000000', paidStableUnits: null, tradedAt: '2026-12-24T10:00:00.000Z',
  assessment: { status: 'watched', score: 60, evaluatedAt: '2026-12-24T10:03:10.000Z' }, tweetVerdicts: ['authentic', 'doubtful'],
};

/** Paid in dollars, a token the system never stored. */
export const UNKNOWN_TOKEN: WalletTradeDto = {
  ...PURCHASE, id: '5f8f8c44b54764421b7156c4', signature: 'sig2', symbol: null, paidLamports: null, paidStableUnits: '25000000',
  assessment: null, tweetVerdicts: [],
};

export const UNCLASSIFIED: WalletTradeDto = {
  ...UNKNOWN_TOKEN, id: '5f8f8c44b54764421b7156c5', signature: 'sig3', kind: 'unclassified', reason: 'several tokens received',
  mint: null, tokenAmount: null, tokenDecimals: null, paidStableUnits: null,
};
