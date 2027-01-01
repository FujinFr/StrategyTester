//! Documents written to MongoDB: serde mirrors of the API's Mongoose entities (the API owns the
//! schema), camelCase on the wire, dates as BSON `DateTime`.
//!
//! ```text
//!  token.rs           TokenDoc          ◄─ mirror of token.entity.ts           (`tokens`)
//!  curve_snapshot.rs  CurveSnapshotDoc  ◄─ mirror of curve-snapshot.entity.ts  (`curvesnapshots`)
//!  assessment.rs      TokenAssessmentDoc  ◄─ mirror of token-assessment.entity.ts  (`tokenassessments`)
//!  paper.rs           PaperPositionDoc, PaperTradeDoc  ◄─ paper-position / paper-trade.entity.ts
//!  performance.rs     PaperPerformanceDoc  ◄─ mirror of paper-performance.entity.ts  (`paperperformances`)
//!  token_return.rs    TokenReturnDoc  ◄─ mirror of token-return.entity.ts  (`tokenreturns`)
//!  return_report.rs   ReturnReportDoc  ◄─ mirror of return-report.entity.ts  (`returnreports`)
//!  market_hype.rs     MarketHypeDoc  ◄─ mirror of market-hype.entity.ts  (`markethypes`)
//!  creator_reputation.rs  CreatorReputationDoc  ◄─ mirror of creator-reputation.entity.ts  (`creatorreputations`)
//!  tweet_verification.rs  TweetRequestDoc  ◄─ read side of tweet-verification.entity.ts  (`tweetverifications`)
//!  helius_event.rs  WalletJobDoc, WalletEventDoc  ◄─ read side of job.entity.ts and helius-webhook.dto.ts  (`jobs`)
//!  wallet_trade.rs  WalletTradeDoc  ◄─ mirror of wallet-trade.entity.ts  (`wallettrades`)
//! ```
mod assessment;
mod creator_reputation;
mod curve_snapshot;
mod helius_event;
mod market_hype;
mod paper;
mod performance;
mod return_report;
mod token;
mod token_return;
mod tweet_verification;
mod wallet_trade;

pub use assessment::{MeasuresDoc, RiskDoc, ScoreDoc, SubScoreDoc, TokenAssessmentDoc};
pub use creator_reputation::{CreatorReputationDoc, ReputationPartDoc};
pub use curve_snapshot::CurveSnapshotDoc;
pub(crate) use curve_snapshot::u64_to_decimal128;
pub use helius_event::{WalletEventDoc, WalletJobDoc};
pub use market_hype::{CURRENT_HYPE, HypePartDoc, MarketHypeDoc};
pub use paper::{PaperPositionDoc, PaperStrategy, PaperTradeDoc, TradeSide};
pub(crate) use paper::{date_from_secs, exit_reason_name, secs_from_date, unevaluable_name};
pub use performance::{PaperPerformanceDoc, PositionResultDoc};
pub use return_report::{CURRENT_RETURNS, ReturnReportDoc, ReturnRowDoc};
pub use token::{TokenDoc, TokenStatus};
pub use token_return::{ReturnMeasureDoc, ReturnOutcome, TokenReturnDoc};
pub use tweet_verification::TweetRequestDoc;
pub(crate) use tweet_verification::{new_request, verdict_name};
pub use wallet_trade::WalletTradeDoc;
