//! Entry points: the loops that own a socket or a schedule. They decide nothing about the data;
//! they connect, read, call the integrations to parse, the services to decide, the repositories
//! to store, and stop cleanly on cancellation.
//!
//! ```text
//!  PumpPortal ws ──► ingest::run_ingestion ──► parse (integrations/pumpportal)
//!   (new tokens)       reconnect · idle          │
//!                                                ▼ gate (services/breaker) ──► TokenSink (repositories)
//! ```
//!
//! The Helius snapshot driver (W5) will live here too.
mod ingest;

pub use ingest::{IngestConfig, SINK_ATTEMPTS, SINK_TIMEOUT, SUBSCRIBE_NEW_TOKEN, run_ingestion};
