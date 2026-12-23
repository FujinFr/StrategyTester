//! What [`super::summarize`] needs to know of a position: far less than the simulation's outcome, so it
//! can also be read back from a stored position.

use crate::paper::{Fill, Leg, PaperOutcome, Unevaluable};

/// A simulated buy or sale: when, and for how much.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Execution {
    /// Unix seconds.
    pub at: u64,
    /// SOL spent (buy) or received after fees (sale), in lamports.
    pub sol_lamports: u64,
}

/// How far a position got.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PositionResult {
    /// Not bought yet.
    Pending,
    /// Bought, not sold yet.
    Open { entry: Execution },
    /// Bought and sold.
    Closed { entry: Execution, exit: Execution },
    /// The snapshots were not in time order.
    Corrupted,
    /// The buy had no price.
    NeverEntered,
    /// Bought, then the curve graduated before a sale.
    Graduated { entry: Execution },
    /// Bought, then the sale had no price for any other reason.
    ExitUnpriced { entry: Execution },
}

impl From<&Fill> for Execution {
    fn from(fill: &Fill) -> Self {
        Self {
            at: fill.at,
            sol_lamports: fill.sol_lamports,
        }
    }
}

impl From<&PaperOutcome> for PositionResult {
    fn from(outcome: &PaperOutcome) -> Self {
        match outcome {
            PaperOutcome::Pending => Self::Pending,
            PaperOutcome::Open { entry, .. } => Self::Open {
                entry: entry.into(),
            },
            PaperOutcome::Closed { entry, exit, .. } => Self::Closed {
                entry: entry.into(),
                exit: exit.into(),
            },
            PaperOutcome::Unevaluable {
                reason: Unevaluable::UnsortedSnapshots,
                ..
            } => Self::Corrupted,
            PaperOutcome::Unevaluable { entry: None, .. } => Self::NeverEntered,
            PaperOutcome::Unevaluable {
                entry: Some(entry),
                reason: Unevaluable::CurveComplete { leg: Leg::Exit },
            } => Self::Graduated {
                entry: entry.into(),
            },
            PaperOutcome::Unevaluable {
                entry: Some(entry), ..
            } => Self::ExitUnpriced {
                entry: entry.into(),
            },
        }
    }
}
