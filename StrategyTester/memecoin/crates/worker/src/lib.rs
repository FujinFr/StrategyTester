//! memecoin-worker — read-only ingestion of Pump.fun token creations into MongoDB.
//!
//! ```text
//!  PumpPortal websocket ──► ingest::run_ingestion ──► TokenSink ──► MongoDB `tokens`
//!   (subscribeNewToken)      parse · reconnect         (trait)       ($setOnInsert upsert)
//! ```
//!
//! The worker only LISTENS: no key, no signature, no transaction, ever.

pub mod config;
pub mod handlers;
pub mod integrations;
pub mod models;
pub mod repositories;
pub mod services;
