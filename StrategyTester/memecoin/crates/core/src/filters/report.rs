//! The verdict: a status and every reason behind it.

use crate::error::CoreError;

/// Final status of a token. The variants are declared from **best to worst**, so the derived
/// ordering (`PartialOrd`/`Ord`) reads `EligiblePaper < Watched < Quarantine < Rejected`, and the
/// status of a report is simply the `max` of its reasons' statuses: the worst reason wins.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Status {
    /// Everything passes, comfortably: may be paper-traded.
    EligiblePaper,
    /// Everything passes but at least one value is close to its limit: keep observing.
    Watched,
    /// Not enough reliable data (missing, stale) or a risk to look at (active authority).
    /// Never a green light, and not a verdict of "dangerous" either.
    Quarantine,
    /// At least one eliminatory criterion fails.
    Rejected,
}

/// What a reason is about.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Criterion {
    /// Token age.
    Age,
    /// The curve measurement as a whole (used when it is missing, stale or unreadable).
    Curve,
    /// SOL really deposited in the curve.
    CurveDepth,
    /// Slippage of the simulated buy.
    Slippage,
    /// Distinct buyers over 5 minutes.
    Buyers,
    /// Creator and linked wallets share.
    CreatorShare,
    /// Share bought in the first slots.
    EarlyBuys,
    /// Top 10 holders share.
    TopHolders,
    /// Creator sales.
    CreatorSells,
    /// Mint / freeze authorities.
    Authorities,
}

/// One explained cause of the status. Each variant carries the measured value and the threshold
/// (when there is one) so a dashboard can print "creator share 25 % > 10 %" without recomputing.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Reason {
    /// A value is under its minimum. → `Rejected`
    BelowMinimum {
        criterion: Criterion,
        value: u64,
        min: u64,
    },
    /// A value is over its maximum. → `Rejected`
    AboveMaximum {
        criterion: Criterion,
        value: u64,
        max: u64,
    },
    /// The curve already graduated: out of the bonding-curve scope. → `Rejected`
    CurveComplete,
    /// The simulated buy is refused by the curve (too little left to sell, or too small).
    /// → `Rejected`
    BuyNotPossible { error: CoreError },
    /// The value passes but lies within the safety margin of its limit. → `Watched`
    NearThreshold {
        criterion: Criterion,
        value: u64,
        limit: u64,
    },
    /// The measurement does not exist. → `Quarantine`
    Missing { criterion: Criterion },
    /// The measurement is older than the allowed age. → `Quarantine`
    Stale {
        criterion: Criterion,
        age_secs: u64,
        max_age_secs: u64,
    },
    /// The measurement claims to be from after `now` (clock skew, bad data). → `Quarantine`
    ObservedInTheFuture { criterion: Criterion },
    /// An authority is still active. → `Quarantine` (conservative default of the spec)
    ActiveAuthority { mint: bool, freeze: bool },
    /// A share above 100 % (10 000 bps) is impossible: corrupt measurement. → `Quarantine`
    OutOfRange { criterion: Criterion, value: u64 },
    /// The curve numbers cannot be priced (empty or inconsistent reserves). → `Quarantine`
    CurveUnreadable { error: CoreError },
}

impl Reason {
    /// The status this reason pushes the token to.
    pub fn status(&self) -> Status {
        match self {
            Reason::BelowMinimum { .. }
            | Reason::AboveMaximum { .. }
            | Reason::CurveComplete
            | Reason::BuyNotPossible { .. } => Status::Rejected,
            Reason::Missing { .. }
            | Reason::Stale { .. }
            | Reason::ObservedInTheFuture { .. }
            | Reason::OutOfRange { .. }
            | Reason::ActiveAuthority { .. }
            | Reason::CurveUnreadable { .. } => Status::Quarantine,
            Reason::NearThreshold { .. } => Status::Watched,
        }
    }
}

/// The complete answer: the status and **all** the reasons (none is dropped), in a fixed order.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FilterReport {
    /// Worst status among the reasons; `EligiblePaper` when there is none.
    pub status: Status,
    /// Every cause, in the order of the criteria. Empty only for `EligiblePaper`.
    pub reasons: Vec<Reason>,
}
