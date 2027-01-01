//! memecoin-core — the pure heart of the module (the Rust twin of engine/).
//! No network, no database, no async: modules are added here as they are written.

pub mod activity;
pub mod curve;
pub mod error;
pub mod filters;
pub mod hype;
pub mod paper;
pub mod performance;
pub mod purchases;
pub mod reputation;
pub mod score;
pub mod tweets;
mod wording;

pub use activity::{DEFAULT_EARLY_SLOTS, Launch, Side, Trade, Wallet, observe_trades};
pub use curve::{BuyQuote, CurveState, FeeBps, SellQuote};
pub use error::{CoreError, Result};
pub use filters::{
    Authorities, Bps, ConfigError, Criterion, FilterConfig, FilterReport, FreshnessError, Measured,
    Reason, Status, TokenObservation, ValidConfig, evaluate,
};
pub use hype::{HypeInput, HypeMeasure, HypeOutcome, HypePart, HypeReport, Series, hype};
pub use paper::{
    CurvePoint, ExitReason, Fill, Leg, Mark, PaperConfig, PaperOutcome, Unevaluable,
    ValidPaperConfig, simulate,
};
pub use performance::{
    Drawdown, Execution, MIN_CLOSED_POSITIONS, OutcomeCounts, Performance, PositionResult,
    summarize,
};
pub use purchases::{
    Doubt, MIN_PAID_LAMPORTS, Payment, TokenChange, WalletAction, WalletChanges, classify,
};
pub use reputation::{
    EARLY_SALE_BPS, MAX_PAST_TOKENS, MIN_PAST_TOKENS, PastToken, ReputationMeasure, ReputationPart,
    reputation,
};
pub use score::{
    ConfidenceLevel, NotScored, Score, ScoreConfig, ScoreReport, SubScore, ValidScoreConfig, score,
};
pub use tweets::{
    Announced, Finding, Handle, Lookup, TokenClaim, TweetClaim, TweetRef, TweetReport,
    TweetUrlError, Verdict, parse_profile_url, parse_tweet_id, parse_tweet_url, verify,
};
