//! What [`super::summarize`] returns.

use crate::filters::Bps;

/// How many positions ended in each state. Their sum is the number of outcomes summarized.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct OutcomeCounts {
    /// Not bought yet: too early, or a late snapshot may still price the entry.
    pub pending: u64,
    /// Bought, not sold yet.
    pub open: u64,
    /// Bought and sold: the only positions the results are computed on.
    pub closed: u64,
    /// The snapshots were not in time order: a fault of the caller, not a market result. Expect 0.
    pub corrupted: u64,
    /// The buy could not be priced: no money was ever at stake.
    pub never_entered: u64,
    /// Bought, then the curve graduated before an exit. Most were probably winning: when this
    /// count is high next to `closed`, the results below are too pessimistic.
    pub graduated: u64,
    /// Bought, then the exit could not be priced for any other reason (no snapshot, stale curve…).
    pub exit_unpriced: u64,
}

/// The largest fall of the simulated capital from its highest point so far.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Drawdown {
    /// The fall in lamports.
    pub lamports: u128,
    /// The largest fall relative to its own peak, rounded down. Above 10 000 when the losses exceed
    /// the initial capital: the simulation never refuses a buy for lack of money. It may come from
    /// another fall than `lamports`.
    pub bps: u64,
}

/// Results of a set of paper positions, net of fees, slippage and latency (all in the fills).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Performance {
    pub counts: OutcomeCounts,
    /// Closed with a profit.
    pub wins: u64,
    /// Closed with a loss. A position closed at exactly its cost is neither a win nor a loss.
    pub losses: u64,
    /// Σ (received − spent) over the closed positions, in lamports.
    pub net_pnl_lamports: i128,
    /// Wins over **all** closed positions, rounded down; `None` without a closed position. Same
    /// definition as the backtester: a position that made nothing did not win.
    pub win_rate_bps: Option<Bps>,
    /// Average profit per closed position, in lamports, rounded down (towards the loss);
    /// `None` without a closed position.
    pub expectancy_lamports: Option<i128>,
    /// Total won over total lost, in bps (`15 000` = 1.5), rounded down; `None` without a loss
    /// (the ratio does not exist, it is not zero).
    pub profit_factor_bps: Option<u128>,
    /// On the realized capital only: the falls of positions still open are not seen.
    pub max_drawdown: Drawdown,
    /// Most SOL committed at the same time in closed and open positions, at cost, in lamports.
    /// Leaves out the positions whose exit has no price, held for an unknown time: see
    /// `unresolved_lamports`.
    pub peak_exposure_lamports: u128,
    /// SOL spent on positions whose exit has no price (`graduated` + `exit_unpriced`), in lamports:
    /// the part of the money the results say nothing about.
    pub unresolved_lamports: u128,
    /// Fewer closed positions than [`super::MIN_CLOSED_POSITIONS`]: conclude nothing.
    pub sample_too_small: bool,
}
