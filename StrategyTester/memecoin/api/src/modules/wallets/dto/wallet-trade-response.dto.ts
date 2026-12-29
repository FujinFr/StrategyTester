// Response contract of /api/memecoin/wallet-trades. Dates are ISO 8601 strings, exact amounts are strings.
import { ApiProperty } from '@nestjs/swagger';
import {
  TOKEN_STATUSES, TWEET_VERDICTS, WALLET_TRADE_KINDS, type TokenStatus, type TweetVerdict, type WalletTradeKind,
} from '../../../interfaces/memecoin.types';

/** The latest verdict of the system on the token bought, not the one of the instant of the purchase. */
export class TradeAssessmentDto {
  @ApiProperty({ enum: TOKEN_STATUSES, description: 'Outcome of the filters' })
  status: TokenStatus;

  @ApiProperty({ type: Number, nullable: true, minimum: 0, maximum: 100, description: 'Score out of 100, null when the filters stopped the token' })
  score: number | null;

  @ApiProperty({ format: 'date-time', description: 'Instant of the verdict (ISO 8601): compare it with tradedAt' })
  evaluatedAt: string;
}

export class WalletTradeDto {
  @ApiProperty({ description: 'Id of the record (24 hexadecimal characters)', example: '5f8f8c44b54764421b7156c3' })
  id: string;

  @ApiProperty({ description: 'Base58 address of the watched wallet' })
  wallet: string;

  @ApiProperty({ description: 'Signature of the transaction, base58' })
  signature: string;

  @ApiProperty({ enum: WALLET_TRADE_KINDS, description: 'buy: one token against SOL or a stablecoin; unclassified: something else, never counted as a purchase' })
  kind: WalletTradeKind;

  @ApiProperty({ type: String, nullable: true, description: 'Why it is unclassified, as an English sentence; null for a purchase' })
  reason: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Base58 address of the token received; null when there were several' })
  mint: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Symbol of the token; null when the token is not one of those the system stored' })
  symbol: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Tokens bought, in smallest units (a u64 in plain digits); null when unclassified' })
  tokenAmount: string | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Decimals of the token; null when unclassified' })
  tokenDecimals: number | null;

  @ApiProperty({ type: String, nullable: true, description: 'SOL given, in lamports, network fee left out (plain digits); null when paid in stablecoin or unclassified' })
  paidLamports: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'USDC and USDT given, in millionths of a dollar (plain digits); null when paid in SOL or unclassified' })
  paidStableUnits: string | null;

  @ApiProperty({ format: 'date-time', description: 'Instant of the transaction on the chain (ISO 8601)' })
  tradedAt: string;

  @ApiProperty({ type: () => TradeAssessmentDto, nullable: true, description: 'Latest verdict of the system on this token, null when it has none' })
  assessment: TradeAssessmentDto | null;

  @ApiProperty({ enum: TWEET_VERDICTS, isArray: true, description: 'Verdicts of the tweets checked for this token, last requested first; the reports are at /tokens/:mint/tweet-verifications' })
  tweetVerdicts: TweetVerdict[];
}

export class WalletTradePageDto {
  @ApiProperty({ type: () => [WalletTradeDto], description: 'Trades of this page, newest first (tradedAt, then _id, descending)' })
  items: WalletTradeDto[];

  @ApiProperty({ type: String, nullable: true, description: 'Opaque cursor of the next page, null on the last page' })
  nextCursor: string | null;
}
