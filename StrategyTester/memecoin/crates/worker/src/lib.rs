//! memecoin-worker — read-only ingestion of Pump.fun token creations into MongoDB.
//!
//! ```text
//!  PumpPortal websocket ──► ingest::run_ingestion ──► TokenSink ──► MongoDB `tokens`
//!   (subscribeNewToken)      parse · reconnect         (trait)       ($setOnInsert upsert)
//! ```
//!
//! The worker only LISTENS: no key, no signature, no transaction, ever.

pub mod credits;
pub mod ingest;
pub mod pubsub;
pub mod settings;
pub mod snapshots;
pub mod store;
