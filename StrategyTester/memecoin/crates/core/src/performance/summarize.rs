//! Computes a [`Performance`] from a set of positions.

use std::num::NonZeroU64;

use crate::curve::FULL_BPS;
use crate::filters::Bps;

use super::position::{Execution, PositionResult};
use super::report::{Drawdown, OutcomeCounts, Performance};

/// Below this many closed positions the results are flagged as too few to conclude. A starting
/// value: memecoin profits are carried by a few positions, so even 100 says little on its own.
pub const MIN_CLOSED_POSITIONS: u64 = 100;

/// Summarizes positions simulated with the same settings, in any order.
///
/// `initial_capital_lamports` is the base of the drawdown only; never zero, or a fall would have no
/// percentage.
///
/// The sums cannot overflow: they add u64 amounts, one per position held in memory.
pub fn summarize(
    positions: &[PositionResult],
    initial_capital_lamports: NonZeroU64,
) -> Performance {
    let counts: OutcomeCounts = count(positions);
    let closed: Vec<ClosedPosition> = positions.iter().filter_map(closed_position).collect();
    let pnls = || closed.iter().map(ClosedPosition::pnl);
    let wins: u64 = pnls().filter(|pnl| *pnl > 0).count() as u64;
    let losses: u64 = pnls().filter(|pnl| *pnl < 0).count() as u64;
    let won: u128 = pnls().filter(|pnl| *pnl > 0).map(i128::unsigned_abs).sum();
    let lost: u128 = pnls().filter(|pnl| *pnl < 0).map(i128::unsigned_abs).sum();
    let net_pnl_lamports: i128 = pnls().sum();

    Performance {
        counts,
        wins,
        losses,
        net_pnl_lamports,
        win_rate_bps: ratio_bps(wins.into(), counts.closed.into()).map(|bps| bps as Bps), // ≤ 10 000: wins is a part of the total
        expectancy_lamports: (counts.closed > 0)
            .then(|| net_pnl_lamports.div_euclid(counts.closed.into())),
        profit_factor_bps: ratio_bps(won, lost),
        max_drawdown: max_drawdown(&closed, initial_capital_lamports),
        peak_exposure_lamports: peak_exposure(positions),
        unresolved_lamports: positions.iter().filter_map(unresolved_cost).sum(),
        sample_too_small: counts.closed < MIN_CLOSED_POSITIONS,
    }
}

/// The two executions of a position that was bought and sold.
struct ClosedPosition {
    entry: Execution,
    exit: Execution,
}

impl ClosedPosition {
    fn pnl(&self) -> i128 {
        i128::from(self.exit.sol_lamports) - i128::from(self.entry.sol_lamports)
    }
}

fn count(positions: &[PositionResult]) -> OutcomeCounts {
    let mut counts = OutcomeCounts::default();
    for position in positions {
        let counter: &mut u64 = match position {
            PositionResult::Pending => &mut counts.pending,
            PositionResult::Open { .. } => &mut counts.open,
            PositionResult::Closed { .. } => &mut counts.closed,
            PositionResult::Corrupted => &mut counts.corrupted,
            PositionResult::NeverEntered => &mut counts.never_entered,
            PositionResult::Graduated { .. } => &mut counts.graduated,
            PositionResult::ExitUnpriced { .. } => &mut counts.exit_unpriced,
        };
        *counter += 1;
    }
    counts
}

fn closed_position(position: &PositionResult) -> Option<ClosedPosition> {
    match *position {
        PositionResult::Closed { entry, exit } => Some(ClosedPosition { entry, exit }),
        _ => None,
    }
}

fn unresolved_cost(position: &PositionResult) -> Option<u128> {
    match position {
        PositionResult::Graduated { entry } | PositionResult::ExitUnpriced { entry } => {
            Some(entry.sol_lamports.into())
        }
        _ => None,
    }
}

/// `part / whole` in bps, rounded down; `None` when `whole` is 0.
fn ratio_bps(part: u128, whole: u128) -> Option<u128> {
    (part * u128::from(FULL_BPS)).checked_div(whole)
}

/// Follows the realized capital from exit to exit. Positions sold in the same second are applied
/// together: their order is unknown, and any chosen order could invent a fall.
fn max_drawdown(closed: &[ClosedPosition], initial_capital_lamports: NonZeroU64) -> Drawdown {
    let mut exits: Vec<(u64, i128)> = closed.iter().map(|p| (p.exit.at, p.pnl())).collect();
    exits.sort_unstable_by_key(|(at, _)| *at);

    let mut capital: i128 = initial_capital_lamports.get().into();
    let mut peak: i128 = capital;
    let mut worst = Drawdown::default();
    for same_second in exits.chunk_by(|(a, _), (b, _)| a == b) {
        capital += same_second.iter().map(|(_, pnl)| pnl).sum::<i128>();
        peak = peak.max(capital);
        let fall: u128 = peak.abs_diff(capital);
        // The peak starts at the initial capital and only rises: never zero nor negative.
        let fall_bps: u128 = ratio_bps(fall, peak.unsigned_abs()).unwrap_or(0);
        worst.lamports = worst.lamports.max(fall);
        worst.bps = worst.bps.max(u64::try_from(fall_bps).unwrap_or(u64::MAX));
    }
    worst
}

/// Highest total cost of the positions held at the same instant. A buy and a sale in the same
/// second count as overlapping: the cautious reading. A sale dated before its buy
/// (impossible from `simulate`) must not panic: hence the saturating subtraction.
fn peak_exposure(positions: &[PositionResult]) -> u128 {
    let mut buys: Vec<(u64, u128)> = Vec::new();
    let mut sales: Vec<(u64, u128)> = Vec::new();
    for position in positions {
        match position {
            PositionResult::Open { entry } => buys.push((entry.at, entry.sol_lamports.into())),
            PositionResult::Closed { entry, exit } => {
                buys.push((entry.at, entry.sol_lamports.into()));
                sales.push((exit.at, entry.sol_lamports.into()));
            }
            _ => {}
        }
    }
    buys.sort_unstable();
    sales.sort_unstable();

    let mut sales = sales.into_iter().peekable();
    let mut held: u128 = 0;
    let mut peak: u128 = 0;
    for (at, cost) in buys {
        held += cost;
        while let Some((_, sold)) = sales.next_if(|(sold_at, _)| *sold_at < at) {
            held = held.saturating_sub(sold);
        }
        peak = peak.max(held);
    }
    peak
}
