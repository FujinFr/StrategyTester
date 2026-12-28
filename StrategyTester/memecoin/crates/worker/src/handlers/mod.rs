//! Entry points: the loops that own a socket or a schedule. They decide nothing about the data;
//! they connect, read, call the integrations to parse, the services to decide, the repositories
//! to store, and stop cleanly on cancellation.
//!
//! ```text
//!  PumpPortal ws ──► ingest::run_ingestion ──► parse (integrations/pumpportal)
//!   (new tokens)       reconnect · idle          │
//!                                                ▼ gate (services/breaker) ──► TokenSink (repositories)
//!
//!  Helius ws ◄─────► curve_feed::run_curve_feed ──► Tracker (services) ──► SnapshotSink (repositories)
//!   (curves)           reconnect · ping · credits               snapshot_writer: never blocks the reading
//! ```
//!
//! `socket` holds what both share: opening a connection, reading it and the way a session ends.
mod curve_feed;
mod ingest;
mod snapshot_writer;
mod socket;

pub use curve_feed::{
    FeedConfig, FeedReport, FeedStats, PING_EVERY, PONG_TIMEOUT, START_QUEUE, SUMMARY_EVERY,
    StartRequest, TrackerHandle, WRITE_QUEUE, run_curve_feed, start_channel,
};
pub use ingest::{IngestConfig, SINK_ATTEMPTS, SINK_TIMEOUT, SUBSCRIBE_NEW_TOKEN, run_ingestion};
pub use snapshot_writer::{DRAIN_TIMEOUT, WRITE_ATTEMPTS, WRITE_TIMEOUT, WriterStats};
