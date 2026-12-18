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
//!   (curves)           accountSubscribe / accountUnsubscribe    writer task: never blocks the reading
//! ```
//!
//! `socket` holds what both share: opening a connection and the way a session ends.
mod curve_feed;
mod ingest;
mod socket;

pub use curve_feed::{
    DRAIN_TIMEOUT, FeedConfig, FeedReport, FeedStats, START_QUEUE, StartRequest, TrackerHandle,
    WRITE_ATTEMPTS, WRITE_QUEUE, WRITE_TIMEOUT, WriterStats, run_curve_feed, start_channel,
};
pub use ingest::{IngestConfig, SINK_ATTEMPTS, SINK_TIMEOUT, SUBSCRIBE_NEW_TOKEN, run_ingestion};
pub use socket::SessionEnd;
