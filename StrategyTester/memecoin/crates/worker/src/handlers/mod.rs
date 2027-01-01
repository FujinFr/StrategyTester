//! Entry points: the loops that own a socket or a schedule. They decide nothing about the data;
//! they connect, read, call the integrations to parse, the services to decide, the repositories
//! to store, and stop cleanly on cancellation.
//!
//! ```text
//!  PumpPortal ws ──► ingest::run_ingestion ──► parse (integrations/pumpportal)
//!   (new tokens)       reconnect · idle          │
//!                                                ▼ gate (services/breaker) ──► TokenSink (repositories)
//!                                                                    │ new token: TrackingSink
//!                                                                    ▼ (only with HELIUS_WS_URL)
//!  Helius ws ◄─────► curve_feed::run_curve_feed ──► Tracker (services) ──► SnapshotSink (repositories)
//!   (curves)           reconnect · ping · credits               snapshot_writer: never blocks the reading
//! ```
//!
//! With `PAPER_ENABLED=true`, `SignalSink` turns every new token into a signal for `paper::run_paper`,
//! which simulates a position on the stored curves, and `performance::run_performance` keeps their
//! results up to date.
//!
//! `AnalysedTokens` and `AnalysedCurves` copy both flows to `analysis::run_analysis`, which reads the
//! trades of the promising tokens and gives every token a verdict (filters, score). With `PAPER_ENABLED=true`,
//! `FilteredBuys` buys the approved ones in a second simulated portfolio, compared with the first.
//!
//! `alerts::run_alerts` tells the operator on Telegram which tokens were approved and what the watched wallets
//! bought (`TELEGRAM_BOT_TOKEN`).
//!
//! `tweets::run_tweet_verifications` answers the verifications asked through the API, on its own.
//!
//! `wallets::run_wallet_events` reads the events Helius sent about the watched wallets, on its own too.
//!
//! `webhook_sync::run_webhook_sync` tells Helius which wallets to watch (`HELIUS_WEBHOOK_SYNC=true`).
//!
//! `market_hype::run_market_hype` keeps the hype of the market up to date, on its own too.
//!
//! `reputation::run_reputations` keeps what became of the creators' past tokens up to date, on its own too.
//!
//! `returns::run_returns` reads the price of the judged tokens again, up to one day later, on its own too.
//!
//! `x_accounts::run_x_accounts` reads which X account every new token names, on its own too.
//!
//! `socket` holds what both share: opening a connection, reading it and the way a session ends.
mod alerts;
mod analysis;
mod analysis_sink;
mod curve_feed;
mod filtered_buys;
mod follow;
mod ingest;
mod lossy_queue;
mod market_hype;
mod paper;
mod performance;
mod reputation;
mod returns;
mod signal_sink;
mod snapshot_writer;
mod socket;
mod tracking_sink;
mod tweets;
#[cfg(test)]
mod tweets_tests;
mod wallets;
#[cfg(test)]
mod wallets_tests;
mod webhook_sync;
mod x_accounts;

pub use alerts::{ALERT_QUEUE, AlertSender, alert_channel, run_alerts};
pub use analysis::{AnalysisConfig, run_analysis};
pub use analysis_sink::{
    ANALYSIS_QUEUE, AnalysedCurves, AnalysedTokens, AnalysisEvent, AnalysisSender, analysis_channel,
};
pub use curve_feed::{
    FeedConfig, FeedReport, FeedStats, FollowRequest, PING_EVERY, PONG_TIMEOUT, START_QUEUE,
    SUMMARY_EVERY, StartRequest, TrackerHandle, WRITE_QUEUE, run_curve_feed, start_channel,
};
pub use filtered_buys::{FILTERED_REASON, FilteredBuys};
pub use follow::ingest_and_follow;
pub use ingest::{IngestConfig, SINK_ATTEMPTS, SINK_TIMEOUT, SUBSCRIBE_NEW_TOKEN, run_ingestion};
pub use market_hype::{HYPE_EVERY, HypeFailure, refresh_hype, run_market_hype};
pub use paper::{PAPER_TICK, PaperDesk, PaperStats, run_paper};
pub use performance::{PERFORMANCE_EVERY, run_performance};
pub use reputation::{REPUTATION_EVERY, refresh_reputations, run_reputations};
pub use returns::{RETURNS_TICK, Round, run_returns, take_round};
pub use signal_sink::{BASELINE_REASON, SIGNAL_QUEUE, SignalSender, SignalSink, signal_channel};
pub use snapshot_writer::{DRAIN_TIMEOUT, WRITE_ATTEMPTS, WRITE_TIMEOUT, WriterStats};
pub use tweets::{BETWEEN_LOOKUPS, MAX_ATTEMPTS, TWEET_TICK, run_tweet_verifications};
pub use wallets::{LinkedTweetRequests, MAX_JOB_ATTEMPTS, WALLET_TICK, run_wallet_events};
pub use webhook_sync::{SYNC_TICK, run_webhook_sync};
pub use x_accounts::{BETWEEN_READS, MAX_READS, X_ACCOUNTS_EVERY, read_x_accounts, run_x_accounts};
