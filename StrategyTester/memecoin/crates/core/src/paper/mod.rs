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
//!  an instant after `now` ─► Pending / Open (nothing is read from the future)
//! ```

mod config;
mod outcome;
mod simulate;

#[cfg(test)]
mod tests;

pub use config::{PaperConfig, ValidPaperConfig};
pub use outcome::{CurvePoint, ExitReason, Fill, Leg, Mark, PaperOutcome, Unevaluable};
pub use simulate::simulate;
