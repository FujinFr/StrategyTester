// Hand-written until the Rust core generates them (ts-rs → memecoin/bindings).
// The list is a value, not only a type: the Mongoose schema of a token takes it as its `enum`.
export const TOKEN_STATUSES = ['rejected', 'quarantined', 'watched', 'paper_eligible'] as const;
export type TokenStatus = (typeof TOKEN_STATUSES)[number];
export type TweetVerdict = 'authentic' | 'doubtful' | 'fake_or_deleted' | 'unverifiable';
export const JOB_KINDS = ['walletEvent'] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export const JOB_STATUSES = ['pending'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];
