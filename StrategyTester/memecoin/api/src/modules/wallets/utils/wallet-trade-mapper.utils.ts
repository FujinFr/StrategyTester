// Trade record + what is known of its token → response DTO.
import type { Types } from 'mongoose';
import type { TweetVerdict } from '../../../interfaces/memecoin.types';
import { decimalToString } from '../../../utils/decimal128';
import type { IAssessmentRecord } from '../../tokens/interfaces/assessment-records.interface';
import type { ITokenRecord } from '../../tokens/interfaces/token-records.interface';
import type { ITweetVerificationRecord } from '../../tweets/interfaces/tweet-records.interface';
import type { TradeAssessmentDto, WalletTradeDto } from '../dto/wallet-trade-response.dto';
import type { IWalletTradeRecord } from '../interfaces/wallet-trade-records.interface';

/** In the order of `trades`. `verifications` keeps its order inside each token. */
export function toWalletTradeDtos(
  trades: IWalletTradeRecord[], tokens: ITokenRecord[], assessments: IAssessmentRecord[], verifications: ITweetVerificationRecord[],
): WalletTradeDto[] {
  const symbols = new Map<string, string>(tokens.map((token) => [token.mint, token.symbol]));
  const verdicts = new Map<string, TradeAssessmentDto>(assessments.map((assessment) => [assessment.mint, toTradeAssessmentDto(assessment)]));
  return trades.map((trade) => ({
    id: trade._id.toHexString(),
    wallet: trade.wallet,
    signature: trade.signature,
    kind: trade.kind,
    reason: trade.reason,
    mint: trade.mint,
    symbol: symbols.get(trade.mint ?? '') ?? null,
    tokenAmount: toAmount(trade.tokenAmount),
    tokenDecimals: trade.tokenDecimals,
    paidLamports: toAmount(trade.paidLamports),
    paidStableUnits: toAmount(trade.paidStableUnits),
    tradedAt: trade.tradedAt.toISOString(),
    assessment: verdicts.get(trade.mint ?? '') ?? null,
    tweetVerdicts: trade.mint === null ? [] : tweetVerdictsOf(trade.mint, verifications),
  }));
}

function toTradeAssessmentDto(assessment: IAssessmentRecord): TradeAssessmentDto {
  return { status: assessment.status, score: assessment.score?.total ?? null, evaluatedAt: assessment.evaluatedAt.toISOString() };
}

function tweetVerdictsOf(mint: string, verifications: ITweetVerificationRecord[]): TweetVerdict[] {
  return verifications.flatMap(({ mint: about, verdict }) => (about === mint && verdict !== null ? [verdict] : []));
}

function toAmount(amount: Types.Decimal128 | null): string | null {
  return amount === null ? null : decimalToString(amount);
}
