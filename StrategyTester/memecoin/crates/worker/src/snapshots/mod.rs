//! Bonding-curve snapshots of freshly created tokens (ADR-018 of the vault).
//!
//! ```text
//!  Helius accountNotification ──► account::decode_bonding_curve ──► DecodedCurve
//!   (base64 account bytes)          (pure, fixed offsets)            Sol(CurveState) | OtherQuote
//!                                                                        │ Sol only
//!                                                                        ▼
//!                              writer::MongoSnapshotWriter::write ──► `curvesnapshots`
//!                              (CurveSnapshotDoc::new, idempotent insert)
//! ```
//!
//! `tracker::Tracker` decides, token by token, what to subscribe, write and unsubscribe.
//!
//! Read-only: this module only decodes and shapes data, it never builds a transaction.

pub mod account;
pub mod doc;
pub mod tracker;
pub mod writer;

pub use account::{DecodeError, DecodedCurve, PUMP_PROGRAM_ID, decode_bonding_curve};
pub use doc::CurveSnapshotDoc;
pub use tracker::{Action, Snapshot, Tracker, TrackerStats};
pub use writer::{MongoSnapshotWriter, WriteError, WriteOutcome};
