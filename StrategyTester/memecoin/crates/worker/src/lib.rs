//! memecoin-worker — read-only ingestion of Pump.fun tokens into MongoDB.
//!
//! Same layers as the NestJS backends (`~/.claude/rules/rust-layout.md`); data flows one way,
//! `integrations` decode at the frontier, `services` decide, `repositories` store:
//!
//! ```text
//!  PumpPortal ws ─► handlers/ingest ─► integrations/pumpportal ─► services/breaker ─► repositories/tokens ─► `tokens`
//!                                       (NewTokenEvent)            (Gate)             (TokenSink)
//!
//!  Helius ws ─────► handlers/curve_feed ─► integrations/solana_pubsub ─► services/curve_tracker ─► repositories/curve_snapshots ─► `curvesnapshots`
//!                                        (AccountUpdate)               │ decodes via integrations/pumpfun     (MongoSnapshotWriter)
//!                                                                      └ services/credit_meter (bytes -> BudgetMode)
//!
//!  config/ (Settings, read at start) · models/ (TokenDoc, CurveSnapshotDoc) shared by repositories · utils/ (shared pure helpers)
//! ```
//!
//! The worker only LISTENS: no key, no signature, no transaction, ever.

pub mod config;
pub mod handlers;
pub mod integrations;
pub mod models;
pub mod repositories;
pub mod services;
pub(crate) mod utils;
