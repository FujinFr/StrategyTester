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
