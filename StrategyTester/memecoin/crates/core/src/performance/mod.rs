//! Results of a set of paper positions (spec § 12). Pure: no I/O, no clock, integers only.
//!
//! ```text
//!  [PositionResult] ┬─ Closed ─────────────► win rate, expectancy, profit factor, drawdown
//!                  ├─ Closed + Open ───────► peak exposure
//!                  └─ Unevaluable ─────────► counted apart, never a win nor a loss
//! ```
//!
//! Results by age, curve progress or score are the same call on a subset of the outcomes.

mod position;
mod report;
mod summarize;

#[cfg(test)]
mod tests;

pub use position::{Execution, PositionResult};
pub use report::{Drawdown, OutcomeCounts, Performance};
pub use summarize::{MIN_CLOSED_POSITIONS, summarize};
