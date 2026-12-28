//! Documents written to MongoDB: serde mirrors of the API's Mongoose entities (the API owns the
//! schema), camelCase on the wire, dates as BSON `DateTime`.
//!
//! ```text
//!  token.rs           TokenDoc          ◄─ mirror of token.entity.ts           (`tokens`)
//!  curve_snapshot.rs  CurveSnapshotDoc  ◄─ mirror of curve-snapshot.entity.ts  (`curvesnapshots`)
//! ```
mod curve_snapshot;
mod paper;
mod token;

pub use curve_snapshot::CurveSnapshotDoc;
pub(crate) use curve_snapshot::u64_to_decimal128;
pub use paper::{PaperPositionDoc, PaperTradeDoc, TradeSide};
pub(crate) use paper::{date_from_secs, exit_reason_name, unevaluable_name};
pub use token::{TokenDoc, TokenStatus};
