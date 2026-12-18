//! Opportunity score (spec § 8): how attractive a token that passed the filters looks, out of 100.
//! A pure decision, no I/O, integers only.
//!
//! ```text
//!  TokenObservation ─┐
//!  FilterReport ─────┤  Quarantine / Rejected ─► NotScored { status, reasons }
//!  ValidScoreConfig ─┼─► score() ─┐
//!  now (Unix secs) ──┘            ▼
//!   13 factors ─► 4 pillars (35 / 15 / 30 / 20) ─► total ─► min(total, cap) if a critical risk
//!   Scored { total, sub-scores, positives, risks, missing data, confidence }
//! ```
//!
//! Each factor is graded 0..=10 000 bps on a linear scale (`Ramp`, in the config); a pillar is the
//! average of its factors; its points are its weight times that average. Missing data earns 0.
//!
//! **Reading a `Score`**: missing data earns 0 instead of being guessed, so `total` alone mixes
//! "weak token" with "token not measured yet". A consumer (paper trading, the API, the front)
//! reads `total` together with `confidence` and `missing`, never `total` alone.

mod compute;
mod config;
mod report;

#[cfg(test)]
mod tests;

pub use compute::score;
pub use config::{Ramp, ScoreConfig, ScoreWeights, ValidScoreConfig};
pub use report::{
    Absence, Confidence, ConfidenceLevel, Factor, FactorScore, MissingData, NotScored, Outcome,
    Pillar, Positive, Risk, RiskLevel, Score, ScoreReport, SubScore, SubScores,
};
