// Types of the memecoin module. Hand-written for now; once the Rust core exists, these become
// re-exports of the types it generates (ts-rs → memecoin/bindings, alias '@bindings').
export type TokenStatus = 'rejected' | 'quarantined' | 'watched' | 'paper_eligible';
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

/** One row of GET /api/memecoin/tokens. */
export interface TokenSummary {
  mint: string;
  symbol: string;
  name: string;
  status: TokenStatus;
  score: Score | null;
  curveProgress: number;
  ageSecs: number;
  /** Spec §15: data older than the configured age, or mock. */
  stale: boolean;
  mock: boolean;
}
