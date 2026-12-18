//! Eliminatory filters (spec § 6) and data freshness (spec § 5): a pure decision, no I/O.
//!
//! ```text
//!  TokenObservation ─┐
//!  ValidConfig ──────┼─► evaluate() ─► FilterReport { status, reasons }
//!  now (Unix secs) ──┘     every criterion is evaluated, none short-circuits
//! ```

mod config;
mod evaluate;
mod observation;
mod report;

#[cfg(test)]
mod tests;

pub use config::{ConfigError, FilterConfig, ValidConfig};
pub use evaluate::evaluate;
pub(crate) use observation::FULL_BPS;
pub use observation::{Authorities, Bps, FreshnessError, Measured, TokenObservation};
pub use report::{Criterion, FilterReport, Reason, Status};
