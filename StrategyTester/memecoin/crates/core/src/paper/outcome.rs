//! What a simulation returns: the state of one paper position at the instant `now`.

use crate::curve::CurveState;
use crate::error::CoreError;

/// One observed state of the bonding curve: a `curve_snapshots` document.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct CurvePoint {
    /// When the state was observed, in Unix seconds.
    pub at: u64,
    /// The curve at that instant.
    pub state: CurveState,
}

/// A simulated execution: what was paid and received, and on which snapshot.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Fill {
    /// Execution instant (decision + latency), Unix seconds.
    pub at: u64,
    /// `at` of the snapshot the price was computed on (≤ `at`): proves the latency.
    pub curve_at: u64,
    /// SOL spent (buy) or received after fees (sell), in lamports.
    pub sol_lamports: u64,
    /// Tokens received (buy) or sold (sell), in base units.
    pub tokens: u64,
    /// SOL that entered the curve (buy, after fees) or left it (sell, before fees), in lamports.
    /// The entry's is added back to the real reserves of later snapshots to value the position:
    /// the snapshots never contain our own (simulated) buy.
    pub curve_lamports: u64,
}

/// Why the position was sold. Same names as the API's `exitReason` (`takeProfit`, …).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ExitReason {
    /// Worth at least `take_profit_bps` more than its cost.
    TakeProfit,
    /// Worth at most `stop_loss_bps` less than its cost.
    StopLoss,
    /// Held for `max_duration_secs`.
    MaxDuration,
}

/// Which execution could not be priced.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Leg {
    /// The buy.
    Entry,
    /// The sell.
    Exit,
}

/// Why an execution has no price. The simulation never invents one (spec § 11).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Unevaluable {
    /// No snapshot at or before the execution instant.
    NoCurve { leg: Leg },
    /// The latest snapshot is older than `max_curve_age_secs` at the execution instant.
    StaleCurve { leg: Leg, curve_at: u64 },
    /// The curve has graduated: the price now comes from the AMM pool, not from this module.
    CurveComplete { leg: Leg },
    /// The curve maths refused the trade (inconsistent snapshot, amount past the reserves…).
    Unpriceable { leg: Leg, error: CoreError },
    /// The snapshots are not in time order: the caller mixed or corrupted the series.
    UnsortedSnapshots,
}

/// The latest known value of an open position.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Mark {
    /// `at` of the snapshot it was computed on.
    pub at: u64,
    /// SOL a sell of the whole position would return there, after fees, in lamports.
    pub value_lamports: u64,
}

/// State of one paper position at `now`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PaperOutcome {
    /// The entry is not executable yet: `now` is before signal + latency.
    Pending,
    /// Bought, not sold yet.
    Open {
        entry: Fill,
        /// Value on the latest snapshot after the entry; `None` before the first one.
        mark: Option<Mark>,
        /// An exit was decided but its execution instant (decision + latency) is after `now`.
        pending_exit: Option<ExitReason>,
    },
    /// Bought and sold.
    Closed {
        entry: Fill,
        exit: Fill,
        reason: ExitReason,
        /// `exit.sol_lamports − entry.sol_lamports` (fees included on both sides).
        pnl_lamports: i128,
    },
    /// An execution could not be priced; `entry` is kept when only the exit failed.
    Unevaluable {
        entry: Option<Fill>,
        reason: Unevaluable,
    },
}
