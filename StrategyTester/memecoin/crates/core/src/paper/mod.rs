//! Paper trading simulation (spec § 11): what a position would have done, never a transaction.
//! A pure decision, no I/O, no clock, integers only.
//!
//! ```text
//!  signal ──+latency──► entry = curve at that instant (≤ max_curve_age old) → buy(position)
//!                        │
//!  each later snapshot ──┤ value = sell_quote(tokens).net_sol
//!                        │   ≥ take profit · ≤ stop loss · instant ≥ deadline (max duration)
//!                        ▼
//!               decision ──+latency──► exit = curve at that instant → sell(tokens)
//!  no snapshot / too old / curve complete ─► Unevaluable (no invented price); missing or stale
//!                     data is final only after max_curve_age (a late snapshot may still come)
//!  an instant after `now − max_ingest_lag` ─► Pending / Open (nothing is read from the future,
//!                     and a snapshot ingested late never changes an outcome already returned)
//! ```

mod config;
mod outcome;
mod simulate;

#[cfg(test)]
mod tests;

pub use config::{PaperConfig, ValidPaperConfig};
pub use outcome::{CurvePoint, ExitReason, Fill, Leg, Mark, PaperOutcome, Unevaluable};
pub use simulate::simulate;
