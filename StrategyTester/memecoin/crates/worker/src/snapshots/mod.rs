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
//! Read-only: this module only decodes and shapes data, it never builds a transaction.

pub mod account;
pub mod doc;
pub mod writer;

pub use account::{DecodeError, DecodedCurve, decode_bonding_curve};
pub use doc::CurveSnapshotDoc;
pub use writer::{MongoSnapshotWriter, WriteError, WriteOutcome};
