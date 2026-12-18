// Types of the memecoin module. Hand-written for now; once the Rust core exists, these become
// re-exports of the types it generates (ts-rs → memecoin/bindings, alias '@bindings').

/** Mirror of memecoin/api HISTORY_ORDERS: oldest first (the API default) or newest first. */
export type HistoryOrder = 'asc' | 'desc';

/** Mirror of memecoin/api TOKEN_STATUSES. */
export const TOKEN_STATUSES = ['rejected', 'quarantined', 'watched', 'paper_eligible'] as const;
export type TokenStatus = (typeof TOKEN_STATUSES)[number];
export type TweetVerdict = 'authentic' | 'doubtful' | 'fake_or_deleted' | 'unverifiable';

/** Spec §8: the explainable score. */
export interface Score {
  total: number;
  safety: number;
  exit: number;
  activity: number;
  distribution: number;
  reasons: string[];
  risks: string[];
  missing_data: string[];
}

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

// Mirrors of the paper-trading DTOs of memecoin/api (src/modules/paper/dto/paper-response.dto.ts).
// Lamport and token amounts are u64 decimal STRINGS; a PnL is a SIGNED decimal string.

/** Mirror of memecoin/api POSITION_STATUSES. */
export const POSITION_STATUSES = ['open', 'closed', 'unevaluable'] as const;
export type PositionStatus = (typeof POSITION_STATUSES)[number];
/** Mirror of memecoin/api EXIT_REASONS. */
export type ExitReason = 'takeProfit' | 'stopLoss' | 'maxDuration' | 'manual' | 'unevaluable';
/** Mirror of memecoin/api TRADE_SIDES. */
export type TradeSide = 'buy' | 'sell';

/** One row of GET /api/memecoin/positions. */
export interface PositionDto {
  id: string;
  mint: string;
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
