//! All MongoDB access of the worker, and the start-up checks on its indexes. **Schema and indexes
//! belong to the API** (Mongoose + `syncIndexes`): the worker creates NO index and NO collection.
//!
//! ```text
//!  TokenSink (trait) ◄── MongoTokenSink          `tokens`          upsert on `mint`, `$setOnInsert`
//!  SnapshotSink (trait) ◄── MongoSnapshotWriter  `curvesnapshots`  insert, unique `{token, capturedAt}`
//!  PaperStorage (trait) ◄── MongoPaperStore      `paperpositions`, `papertrades`  one position per signal
//!  MongoPerformanceStore                         `paperpositions` → `paperperformances`, one report per strategy
//!  MongoHypeStore                                `tokens`, `tokenassessments` → `markethypes`, one report
//!  MongoReturnStore                              `tokenreturns` → `returnreports`  prices after a final verdict, one report
//!  MongoReputationStore                          `tokens`, `tokenassessments` → `creatorreputations`, one per creator
//!  MongoXAccountStore                            `tokens.xAccount`  the X account each token names
//!  MongoCurveReader                              `curvesnapshots`  reads the points a simulation needs
//!  AssessmentStorage (trait) ◄── MongoAssessmentStore  `tokenassessments`, `tokens.status`  one verdict per token
//!  TweetStorage (trait) ◄── MongoTweetStore      `tweetverifications`  takes the requests, writes the reports
//!  WalletJobs (trait) ◄── MongoWalletJobs       `jobs`, `watchedwallets` → `wallettrades`  one trade per transaction and wallet
//!  WatchedWallets (trait) ◄── MongoWatchedWallets  `watchedwallets`  the active ones
//!  unique_*_index_exists                         start-up guards (refuse to run without the index)
//!  wait_until_ready                              bounded wait for a start-up condition
//! ```
mod assessment_store;
mod curve_reader;
mod curve_snapshots;
mod hype_store;
mod indexes;
mod paper_storage;
mod paper_store;
mod performance_store;
mod reputation_store;
mod return_store;
mod snapshot_sink;
mod token_sink;
mod tokens;
mod tweet_store;
mod wait;
mod wallet_jobs;
mod watched_wallets;
mod x_account_store;

pub use assessment_store::{AssessmentStorage, MongoAssessmentStore};
pub use curve_reader::MongoCurveReader;
pub use curve_snapshots::{MongoSnapshotWriter, WriteError, WriteOutcome};
pub use hype_store::MongoHypeStore;
pub(crate) use indexes::{
    ASSESSMENTS_COLLECTION, CREATOR_REPUTATIONS_COLLECTION, JOBS_COLLECTION,
    MARKET_HYPES_COLLECTION, PAPER_PERFORMANCES_COLLECTION, PAPER_POSITIONS_COLLECTION,
    PAPER_TRADES_COLLECTION, RETURN_REPORTS_COLLECTION, SNAPSHOTS_COLLECTION,
    TOKEN_RETURNS_COLLECTION, TOKENS_COLLECTION, TWEET_VERIFICATIONS_COLLECTION,
    WALLET_TRADES_COLLECTION, WATCHED_WALLETS_COLLECTION,
};
pub use indexes::{
    unique_assessment_index_exists, unique_mint_index_exists, unique_paper_indexes_exist,
    unique_return_index_exists, unique_snapshot_index_exists, unique_tweet_request_index_exists,
    unique_wallet_trade_index_exists,
};
pub use paper_storage::PaperStorage;
pub use paper_store::{MongoPaperStore, PaperSignal, PaperStoreError, SaveOutcome};
pub use performance_store::MongoPerformanceStore;
pub use reputation_store::{CreatorPast, MongoReputationStore};
pub use return_store::MongoReturnStore;
pub use snapshot_sink::SnapshotSink;
pub use token_sink::{RecordOutcome, SinkError, TokenSink};
pub use tokens::MongoTokenSink;
pub use tweet_store::{
    CheckedTweet, LEASE, MongoTweetStore, NextCheck, TokenIdentity, TweetStorage,
};
pub use wait::{Readiness, WaitSchedule, wait_until_ready};
pub use wallet_jobs::{JobOutcome, MongoWalletJobs, WALLET_JOB_LEASE, WalletJobs};
pub use watched_wallets::{MongoWatchedWallets, WatchedWallets};
pub use x_account_store::{MongoXAccountStore, UnreadToken};
