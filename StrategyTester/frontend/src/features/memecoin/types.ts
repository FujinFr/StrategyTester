// Types of the memecoin module. Hand-written for now; once the Rust core exists, these become
// re-exports of the types it generates (ts-rs → memecoin/bindings, alias '@bindings').

/** Mirror of memecoin/api HISTORY_ORDERS: oldest first (the API default) or newest first. */
export type HistoryOrder = 'asc' | 'desc';

/** Mirror of memecoin/api TOKEN_STATUSES. */
export const TOKEN_STATUSES = ['rejected', 'quarantined', 'watched', 'paper_eligible'] as const;
export type TokenStatus = (typeof TOKEN_STATUSES)[number];

// Mirrors of the response DTOs of memecoin/api (src/modules/tokens/dto/tokens-response.dto.ts).
// Every u64 amount is a decimal STRING: never convert it to a number to compute (see formatSol / formatTokens).

/** One row of GET /api/memecoin/tokens. */
export interface TokenDto {
  mint: string;
  name: string;
  symbol: string;
  creator: string;
  /** ISO 8601 instant the token was created on-chain. */
  createdAt: string;
  status: TokenStatus;
  /** Launched in Pump.fun's mayhem mode; null or absent when unknown. */
  isMayhem?: boolean | null;
  /** X account its metadata name (lower case, no @): it proves no link with it. Null when none; absent from an older API. */
  xHandle?: string | null;
}

export interface CurveSnapshotDto {
  /** ISO 8601 instant the bonding-curve state was read. */
  capturedAt: string;
  /** Lamports (u64 string). */
  virtualSolReserves: string;
  /** Smallest token units (u64 string). */
  virtualTokenReserves: string;
  /** Lamports (u64 string). */
  realSolReserves: string;
  /** Smallest token units (u64 string). */
  realTokenReserves: string;
  isCurveComplete: boolean;
}

/** GET /api/memecoin/tokens/:mint */
export interface TokenDetailDto extends TokenDto {
  latestSnapshot: CurveSnapshotDto | null;
  /** Latest verdict; null when none was given yet, absent from an API older than the verdicts. */
  assessment?: AssessmentDto | null;
}

export interface TokenPageDto {
  items: TokenDto[];
  /** Opaque; null on the last page. */
  nextCursor: string | null;
}

export interface SnapshotPageDto {
  items: CurveSnapshotDto[];
  nextCursor: string | null;
}

// Mirrors of the verdict DTOs of memecoin/api (src/modules/tokens/dto/assessment-response.dto.ts).
// Bps = 1/100 of a percent. Sentences are in English, written by the Rust core. Null = not measured, never 0.

/** Mirror of memecoin/api CONFIDENCE_LEVELS. */
export type ConfidenceLevel = 'low' | 'medium' | 'high';

/** Points earned out of the most this part of the score can give. */
export interface SubScoreDto {
  points: number;
  max: number;
}

export interface RiskDto {
  text: string;
  /** Caps the whole score. */
  isCritical: boolean;
}

/** Spec §8: the explainable score, out of 100. */
export interface ScoreDto {
  total: number;
  /** Before the cap of a critical risk. */
  uncappedTotal: number;
  security: SubScoreDto;
  exit: SubScoreDto;
  activity: SubScoreDto;
  distribution: SubScoreDto;
  positives: string[];
  risks: RiskDto[];
  missing: string[];
  confidence: ConfidenceLevel;
  /** Share of the score that was measured. */
  coverageBps: number;
}

/** The activity is that of the last 5 minutes. */
export interface AssessmentMeasuresDto {
  realSolLamports: string | null;
  volumeLamports: string | null;
  trades: number | null;
  distinctBuyers: number | null;
  distinctSellers: number | null;
  creatorShareBps: number | null;
  /** Share of their own tokens the creator already sold. */
  creatorSoldBps: number | null;
  earlyBuyShareBps: number | null;
  top10ShareBps: number | null;
  roundTripShareBps: number | null;
}

/** Latest verdict on a token. */
export interface AssessmentDto {
  evaluatedAt: string;
  /** The token is not followed any more. */
  isFinal: boolean;
  status: TokenStatus;
  /** Why this status. */
  reasons: string[];
  /** Null when the filters stopped the token. */
  score: ScoreDto | null;
  measures: AssessmentMeasuresDto;
}

/** One row of GET /api/memecoin/opportunities: a token that passed the filters. */
export interface OpportunityDto extends TokenDto {
  assessment: AssessmentDto;
}

export interface OpportunityPageDto {
  items: OpportunityDto[];
  nextCursor: string | null;
}

// Mirrors of the paper-trading DTOs of memecoin/api (src/modules/paper/dto/paper-response.dto.ts).
// Lamport and token amounts are u64 decimal STRINGS; a PnL is a SIGNED decimal string.

/** Mirror of memecoin/api PAPER_STRATEGIES: `baseline` buys every new token, `filtered` the ones the filters approve. */
export const PAPER_STRATEGIES = ['baseline', 'filtered'] as const;
export type PaperStrategy = (typeof PAPER_STRATEGIES)[number];
/** Mirror of memecoin/api POSITION_STATUSES. */
export const POSITION_STATUSES = ['open', 'closed', 'unevaluable'] as const;
export type PositionStatus = (typeof POSITION_STATUSES)[number];
/** Mirror of memecoin/api EXIT_REASONS. */
export type ExitReason = 'takeProfit' | 'stopLoss' | 'maxDuration' | 'manual' | 'unevaluable';
/** Mirror of memecoin/api UNEVALUABLE_REASONS: why a sale has no price. */
export type UnevaluableReason = 'noCurve' | 'staleCurve' | 'curveComplete' | 'unpriceable' | 'unsortedSnapshots';
/** Mirror of memecoin/api TRADE_SIDES. */
export type TradeSide = 'buy' | 'sell';

/** One row of GET /api/memecoin/positions. */
export interface PositionDto {
  id: string;
  mint: string;
  strategy: PaperStrategy;
  status: PositionStatus;
  /** ISO 8601 instant of the simulated entry. */
  openedAt: string;
  closedAt: string | null;
  /** Lamports spent on the entry, fees included (u64 string). */
  entrySolLamports: string;
  /** Smallest token units bought (u64 string). */
  tokensQty: string;
  /** Lamports received on the exit, after fees (u64 string); null while open or unevaluable. */
  exitSolLamports: string | null;
  exitReason: ExitReason | null;
  /** Null unless the position is unevaluable. */
  unevaluableReason: UnevaluableReason | null;
  decisionReasons: string[];
}

/** One simulated execution of a position (its decision log). */
export interface TradeDto {
  id: string;
  side: TradeSide;
  at: string;
  solLamports: string;
  tokens: string;
  /** Instant of the curve snapshot the price came from (≤ `at`: proves the latency). */
  curveSnapshotAt: string;
  reasons: string[];
}

/** GET /api/memecoin/positions/:id */
export interface PositionDetailDto extends PositionDto {
  trades: TradeDto[];
}

export interface PositionPageDto {
  items: PositionDto[];
  nextCursor: string | null;
}

/** GET /api/memecoin/portfolio */
export interface PortfolioDto {
  initialCapitalLamports: string;
  /** Signed lamports (decimal string). */
  realizedPnlLamports: string;
  /** Closed positions left out of realizedPnlLamports (amount missing or not a u64), still counted in closedPositions: above 0, the realised PnL is partial. */
  skippedPositions: number;
  openPositions: number;
  closedPositions: number;
  unevaluablePositions: number;
  /** Null until current prices are known. */
  unrealizedPnlLamports: string | null;
  maxDrawdownPct: number | null;
}

/** GET /api/memecoin/performance: results of the closed positions, computed every few minutes by the worker. Bps = 1/100 of a percent. */
export interface PerformanceDto {
  /** ISO 8601 instant of the computation: the age of the figures. */
  computedAt: string;
  initialCapitalLamports: string;
  openPositions: number;
  closedPositions: number;
  /** The curve graduated before the sale: no price. */
  graduatedPositions: number;
  /** The sale had no price for any other reason. */
  unpricedPositions: number;
  /** Stored positions nothing can be concluded from; expect 0. */
  unreadablePositions: number;
  wins: number;
  losses: number;
  /** Signed lamports (decimal string). */
  netPnlLamports: string;
  /** Null without a closed position. */
  winRateBps: number | null;
  /** Average signed lamports per closed position; null without one. */
  expectancyLamports: string | null;
  /** Total won over total lost (15000 = 1.5); null without a loss. */
  profitFactorBps: number | null;
  maxDrawdownLamports: string;
  /** Can exceed 10000: losses above the capital. */
  maxDrawdownBps: number;
  peakExposureLamports: string;
  /** Lamports spent on positions whose sale has no price: the results say nothing about them. */
  unresolvedLamports: string;
  /** Fewer closed positions than minClosedPositions: conclude nothing. */
  isSampleTooSmall: boolean;
  minClosedPositions: number;
}

// Mirrors of the tweet verification DTOs of memecoin/api (src/modules/tweets/dto/tweets-response.dto.ts).

/** Mirror of memecoin/api TWEET_VERDICTS. */
export type TweetVerdict = 'authentic' | 'doubtful' | 'fake_or_deleted' | 'unverifiable';
/** Mirror of memecoin/api TWEET_VERIFICATION_STATUSES: `pending` while a check is still to come. */
export type TweetVerificationStatus = 'pending' | 'done';

/** One verification of a tweet: the request, then its report. */
export interface TweetVerificationDto {
  id: string;
  /** Decimal text: a tweet id does not fit a JS number. */
  tweetId: string;
  /** Account written in the link, without @: a claim, not the author. */
  account: string | null;
  mint: string | null;
  status: TweetVerificationStatus;
  /** Null before the first check; a pending verification can hold the verdict of a former one. */
  verdict: TweetVerdict | null;
  /** Sentences written by the core. */
  reasons: string[];
  /** Real author given by X, without @. */
  author: string | null;
  postedAt: string | null;
  requestedAt: string;
  checkedAt: string | null;
}

/** GET /api/memecoin/tokens/:mint/tweet-verifications: the 50 last requested, newest first. */
export interface TweetVerificationListDto {
  items: TweetVerificationDto[];
}

// Mirrors of the watched-wallet DTOs of memecoin/api (src/modules/wallets/dto/wallet-response.dto.ts).

/** One row of GET /api/memecoin/watched-wallets. */
export interface WatchedWalletDto {
  address: string;
  /** False once the wallet was removed from the watch list. */
  active: boolean;
  createdAt: string;
  deactivatedAt: string | null;
}

export interface WatchedWalletPageDto {
  items: WatchedWalletDto[];
  nextCursor: string | null;
}

// Mirrors of the purchase DTOs of memecoin/api (src/modules/wallets/dto/wallet-trade-response.dto.ts).

/** Mirror of memecoin/api WALLET_TRADE_KINDS. */
export type WalletTradeKind = 'buy' | 'unclassified';

/** Latest verdict on the token bought, not the one of the instant of the purchase. */
export interface TradeAssessmentDto {
  status: TokenStatus;
  /** Null when the filters stopped the token. */
  score: number | null;
  evaluatedAt: string;
}

/** One row of GET /api/memecoin/wallet-trades. Amounts are u64 decimal STRINGS, null when unknown. */
export interface WalletTradeDto {
  id: string;
  wallet: string;
  signature: string;
  kind: WalletTradeKind;
  /** Sentence; null for a purchase. */
  reason: string | null;
  /** Null when several tokens were received. */
  mint: string | null;
  /** Null when the system never stored this token. */
  symbol: string | null;
  tokenAmount: string | null;
  tokenDecimals: number | null;
  /** SOL given, network fee left out; null when paid in dollars. */
  paidLamports: string | null;
  /** USDC and USDT given, in millionths of a dollar; null when paid in SOL. */
  paidStableUnits: string | null;
  tradedAt: string;
  assessment: TradeAssessmentDto | null;
  tweetVerdicts: TweetVerdict[];
}

export interface WalletTradePageDto {
  items: WalletTradeDto[];
  nextCursor: string | null;
}

/** Mirror of memecoin/api HYPE_MEASURES. */
export type HypeMeasure = 'solPrice' | 'creations' | 'tokenVolume';

/** What one measure brings to the hype. */
export interface HypePartDto {
  measure: HypeMeasure;
  /** 0 when the measure is missing: `text` says why. */
  points: number;
  max: number;
  /** Now over the average of its own history (10000 = as usual); null when it cannot be compared. */
  ratioBps: number | null;
  /** One sentence. */
  text: string;
}

/** Mirror of memecoin/api META_WINDOWS: tokens created over the last N hours. */
export const META_WINDOWS = [1, 6, 24] as const;
export type MetaWindow = (typeof META_WINDOWS)[number];

/** A word that several creators put in the name of their tokens. */
export interface MetaDto {
  word: string;
  tokens: number;
  /** 3 at least. */
  creators: number;
  /** Tokens whose curve was known at their last verdict: the others say nothing. */
  judged: number;
  /** Among those judged, the tokens whose price had at least doubled. */
  pumped: number;
  /** Up to 3, the pumped ones first. */
  examples: { mint: string; name: string; symbol: string }[];
}

/** GET /api/memecoin/market/metas. */
export interface MetasDto {
  /** ISO 8601 instant of the count. */
  computedAt: string;
  hours: MetaWindow;
  /** Created over these hours. */
  tokens: number;
  metas: MetaDto[];
}

/** Mirror of memecoin/api RETURN_HORIZONS_SECS: when the price is read again, in seconds after the last verdict. */
export const RETURN_HORIZONS_SECS = [60, 300, 3_600, 86_400] as const;
export type ReturnHorizonSecs = (typeof RETURN_HORIZONS_SECS)[number];

/** What the price did after one verdict, at one horizon, all tokens together. */
export interface ReturnRowDto {
  status: TokenStatus;
  horizonSecs: ReturnHorizonSecs;
  /** Tokens whose price was read. */
  measured: number;
  /** Left the curve: price not read, often winners. */
  graduated: number;
  /** Price not read in time. */
  missing: number;
  /** Out of `measured`, like `doubled`. */
  rose: number;
  doubled: number;
  /** Before fees, 10000 = doubled; null when nothing was measured. */
  medianReturnBps: number | null;
}

/** GET /api/memecoin/market/returns. */
export interface ReturnsDto {
  /** ISO 8601 instant of the count. */
  computedAt: string;
  /** The verdicts counted are later than this (ISO 8601). */
  since: string;
  rows: ReturnRowDto[];
}

/** GET /api/memecoin/market/hype. */
export interface HypeDto {
  /** ISO 8601 instant of the computation: the age of the report. */
  computedAt: string;
  /** Out of 100, 50 = a usual market; null while a history is too short or nothing is measured. */
  score: number | null;
  parts: HypePartDto[];
}

/** Mirror of memecoin/api REPUTATION_MEASURES. */
export type ReputationMeasure = 'rejected' | 'averageScore' | 'earlySales';

/** One measure made on the latest tokens of a creator. */
export interface ReputationPartDto {
  measure: ReputationMeasure;
  /** Share in basis points (rejected, earlySales) or score out of 100 (averageScore); null: too few tokens analysed. */
  value: number | null;
  /** Tokens the measure is known for. */
  sample: number;
  /** One sentence. */
  text: string;
}

/** What became of the latest tokens of a creator. */
export interface ReputationDto {
  /** ISO 8601 instant of the computation. */
  computedAt: string;
  parts: ReputationPartDto[];
}

/** The X account a token names, and who else names it. Written by the creator: it proves no link with the account. */
export interface AnnouncedXAccountDto {
  /** Lower case, without @. */
  handle: string;
  otherCreators: number;
  /** Tokens of those other creators. */
  otherTokens: number;
}

/** GET /api/memecoin/tokens/:mint/creator. */
export interface TokenCreatorDto {
  creator: string;
  /** This token included. */
  knownTokens: number;
  /** ISO 8601 instant of the oldest token of the database: what came before is unknown. */
  observedSince: string;
  /** null under 3 known tokens, or until it is computed. */
  reputation: ReputationDto | null;
  /** null when the metadata name none, or were not read. */
  xAccount: AnnouncedXAccountDto | null;
}
