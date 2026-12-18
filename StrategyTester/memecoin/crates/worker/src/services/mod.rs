//! Rules and orchestration, pure: no socket, no driver, no clock of their own (the caller passes
//! `now`), so every rule is tested with plain values.
//!
//! ```text
//!  breaker        SinkBreaker      stops waiting on a database that is down (Gate: Write | Skip)
//!  curve_tracker  Tracker          which tokens to follow; subscribe / write / unsubscribe actions
//!  credit_meter   CreditMeter      Helius credits used this month -> BudgetMode (Normal | Degraded)
//! ```
mod breaker;
mod credit_meter;
mod curve_tracker;

pub use breaker::BreakerConfig;
pub(crate) use breaker::{Gate, SinkBreaker};
pub use credit_meter::{BudgetMode, CreditMeter};
pub use curve_tracker::{Action, Snapshot, Tracker, TrackerStats};
