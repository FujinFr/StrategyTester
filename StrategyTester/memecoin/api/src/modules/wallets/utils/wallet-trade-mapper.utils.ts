// Trade record + what is known of its token → response DTO.
import type { TweetVerdict } from '../../../interfaces/memecoin.types';
import { decimalToStringOrNull } from '../../../utils/decimal128';
import type { IAssessmentRecord } from '../../tokens/interfaces/assessment-records.interface';
import type { ITokenRecord } from '../../tokens/interfaces/token-records.interface';
import type { ITweetVerdict } from '../../tweets/interfaces/tweet-records.interface';
import type { TradeAssessmentDto, WalletTradeDto } from '../dto/wallet-trade-response.dto';
import type { IWalletTradeRecord } from '../interfaces/wallet-trade-records.interface';

/** In the order of `trades`. `tweets` keeps its order inside each token. */
export function toWalletTradeDtos(
  trades: IWalletTradeRecord[], tokens: ITokenRecord[], assessments: IAssessmentRecord[], tweets: ITweetVerdict[],
): WalletTradeDto[] {
  const symbols = new Map<string, string>(tokens.map((token) => [token.mint, token.symbol]));
  const verdicts = new Map<string, TradeAssessmentDto>(assessments.map((assessment) => [assessment.mint, toTradeAssessmentDto(assessment)]));
  const tweetVerdicts: Map<string, TweetVerdict[]> = verdictsByMint(tweets);
  return trades.map((trade) => ({
    id: trade._id.toHexString(),
    wallet: trade.wallet,
    signature: trade.signature,
    kind: trade.kind,
    reason: trade.reason,
    mint: trade.mint,
    symbol: symbols.get(trade.mint ?? '') ?? null,
    tokenAmount: decimalToStringOrNull(trade.tokenAmount),
    tokenDecimals: trade.tokenDecimals,
    paidLamports: decimalToStringOrNull(trade.paidLamports),
    paidStableUnits: decimalToStringOrNull(trade.paidStableUnits),
    tradedAt: trade.tradedAt.toISOString(),
    assessment: verdicts.get(trade.mint ?? '') ?? null,
    tweetVerdicts: tweetVerdicts.get(trade.mint ?? '') ?? [],
  }));
}

function toTradeAssessmentDto(assessment: IAssessmentRecord): TradeAssessmentDto {
  return { status: assessment.status, score: assessment.score?.total ?? null, evaluatedAt: assessment.evaluatedAt.toISOString() };
}

function verdictsByMint(tweets: ITweetVerdict[]): Map<string, TweetVerdict[]> {
  const byMint = new Map<string, TweetVerdict[]>();
  for (const { mint, verdict } of tweets) {
    const known: TweetVerdict[] | undefined = byMint.get(mint);
    if (known) known.push(verdict);
    else byMint.set(mint, [verdict]);
  }
  return byMint;
}
