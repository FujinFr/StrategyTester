//! Bonding-curve snapshots of freshly created tokens (ADR-018 of the vault).
//!
//! ```text
//!  Helius accountNotification ──► account::decode_bonding_curve ──► DecodedCurve
//!   (base64 account bytes)          (pure, fixed offsets)            Sol(CurveState) | OtherQuote
//!                                                                        │ Sol only
//!                                                                        ▼
//!                                         doc::CurveSnapshotDoc::new ──► `curvesnapshots`
//! ```
//!
//! Read-only: this module only decodes and shapes data, it never builds a transaction.

pub mod account;
pub mod doc;

pub use account::{DecodeError, DecodedCurve, decode_bonding_curve};
pub use doc::CurveSnapshotDoc;
