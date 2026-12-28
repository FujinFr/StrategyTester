//! Hype of the memecoin market, out of 100: is it hot right now, compared with its own past?
//! A pure decision, no I/O, integers only.
//!
//! ```text
//!  SOL price ─────────┐  each one: now / average of its own history
//!  tokens created ────┼─► ratio ─► Ramp ─► points (40 / 30 / 30) ─► total
//!  volume per token ──┘
//! ```
//!
//! No measure is compared with a fixed level: what is "a lot" changes with the market. A measure
//! that is missing now earns 0 and is reported as such; a history too short for any measure gives no
//! total at all, because there is nothing to compare with.

mod compute;
mod config;
mod report;

#[cfg(test)]
mod tests;

pub use compute::hype;
pub use config::{HYPE_WEIGHTS_TOTAL, HypeScale};
pub use report::{HypeInput, HypeMeasure, HypeOutcome, HypePart, HypeReport, Series};
