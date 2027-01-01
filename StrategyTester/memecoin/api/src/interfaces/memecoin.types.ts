// Hand-written until the Rust core generates them (ts-rs → memecoin/bindings).
// The list is a value, not only a type: the Mongoose schema of a token takes it as its `enum`.
export const TOKEN_STATUSES = ['rejected', 'quarantined', 'watched', 'paper_eligible'] as const;
export type TokenStatus = (typeof TOKEN_STATUSES)[number];
/** How much of the score rests on real measures. */
export const CONFIDENCE_LEVELS = ['low', 'medium', 'high'] as const;
export type ConfidenceLevel = (typeof CONFIDENCE_LEVELS)[number];
/** Direction of a snapshot history: oldest first (default) or newest first. */
export const HISTORY_ORDERS = ['asc', 'desc'] as const;
export type HistoryOrder = (typeof HISTORY_ORDERS)[number];
export const TWEET_VERDICTS = ['authentic', 'doubtful', 'fake_or_deleted', 'unverifiable'] as const;
export type TweetVerdict = (typeof TWEET_VERDICTS)[number];
/** `pending`: the worker has (or will retry) a check to do; `done`: the verdict is final until someone asks again. */
export const TWEET_VERIFICATION_STATUSES = ['pending', 'done'] as const;
export type TweetVerificationStatus = (typeof TWEET_VERIFICATION_STATUSES)[number];
export const JOB_KINDS = ['walletEvent'] as const;
export type JobKind = (typeof JOB_KINDS)[number];
/** `failed`: the worker gave up on this event (see `error`). */
export const JOB_STATUSES = ['pending', 'done', 'failed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
/** What a watched wallet did: `unclassified` = it got or paid something that cannot be called a purchase for sure (spec §10.2). */
export const WALLET_TRADE_KINDS = ['buy', 'unclassified'] as const;
export type WalletTradeKind = (typeof WALLET_TRADE_KINDS)[number];

// Paper trading (spec §11). `unevaluable` is a status, never a price of 0: no price is ever invented.
export const POSITION_STATUSES = ['open', 'closed', 'unevaluable'] as const;
export type PositionStatus = (typeof POSITION_STATUSES)[number];
/** The simulated portfolios, each with its own results: `baseline` buys every new token, `filtered` the ones the filters approve. */
export const PAPER_STRATEGIES = ['baseline', 'filtered'] as const;
export type PaperStrategy = (typeof PAPER_STRATEGIES)[number];
export const EXIT_REASONS = ['takeProfit', 'stopLoss', 'maxDuration', 'manual', 'unevaluable'] as const;
export type ExitReason = (typeof EXIT_REASONS)[number];
/** Why a bought position has no exit price. `curveComplete` = graduated: often a winner, so it is counted apart. */
export const UNEVALUABLE_REASONS = ['noCurve', 'staleCurve', 'curveComplete', 'unpriceable', 'unsortedSnapshots'] as const;
export type UnevaluableReason = (typeof UNEVALUABLE_REASONS)[number];
export const TRADE_SIDES = ['buy', 'sell'] as const;
export type TradeSide = (typeof TRADE_SIDES)[number];

/** What the hype of the market is made of: price of SOL, tokens created per hour, average volume of an analysed token. */
export const HYPE_MEASURES = ['solPrice', 'creations', 'tokenVolume'] as const;
export type HypeMeasure = (typeof HYPE_MEASURES)[number];

/** When the price of a token is read again, in seconds after its final verdict. Mirror of `HORIZONS` (crates/worker/src/services/price_follow.rs). */
export const RETURN_HORIZONS_SECS = [60, 300, 3_600, 86_400] as const;
export type ReturnHorizonSecs = (typeof RETURN_HORIZONS_SECS)[number];
/** `graduated`: it trades elsewhere, its price is not read. `missing`: not read in time, never a price of 0. */
export const RETURN_OUTCOMES = ['measured', 'graduated', 'missing'] as const;
export type ReturnOutcome = (typeof RETURN_OUTCOMES)[number];

/** What is measured on the past tokens of a creator: share rejected by the filters, average score, share they sold early. */
export const REPUTATION_MEASURES = ['rejected', 'averageScore', 'earlySales'] as const;
export type ReputationMeasure = (typeof REPUTATION_MEASURES)[number];
