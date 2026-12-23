//! Computes a [`Performance`] from the outcomes of `paper::simulate`.

use std::num::NonZeroU64;

use crate::curve::FULL_BPS;
use crate::filters::Bps;
use crate::paper::{Fill, Leg, PaperOutcome, Unevaluable};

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
pub fn summarize(outcomes: &[PaperOutcome], initial_capital_lamports: NonZeroU64) -> Performance {
    let counts: OutcomeCounts = count(outcomes);
    let closed: Vec<ClosedPosition> = outcomes.iter().filter_map(closed_position).collect();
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
        peak_exposure_lamports: peak_exposure(outcomes),
        unresolved_lamports: outcomes.iter().filter_map(unresolved_cost).sum(),
        sample_too_small: counts.closed < MIN_CLOSED_POSITIONS,
    }
}

/// The two executions of a position that was bought and sold.
struct ClosedPosition {
    entry: Fill,
    exit: Fill,
}

impl ClosedPosition {
    fn pnl(&self) -> i128 {
        i128::from(self.exit.sol_lamports) - i128::from(self.entry.sol_lamports)
    }
}

fn count(outcomes: &[PaperOutcome]) -> OutcomeCounts {
    let mut counts = OutcomeCounts::default();
    for outcome in outcomes {
        let counter: &mut u64 = match outcome {
            PaperOutcome::Pending => &mut counts.pending,
            PaperOutcome::Open { .. } => &mut counts.open,
            PaperOutcome::Closed { .. } => &mut counts.closed,
            PaperOutcome::Unevaluable {
                reason: Unevaluable::UnsortedSnapshots,
                ..
            } => &mut counts.corrupted,
            PaperOutcome::Unevaluable { entry: None, .. } => &mut counts.never_entered,
            PaperOutcome::Unevaluable {
                entry: Some(_),
                reason: Unevaluable::CurveComplete { leg: Leg::Exit },
            } => &mut counts.graduated,
            PaperOutcome::Unevaluable { entry: Some(_), .. } => &mut counts.exit_unpriced,
        };
        *counter += 1;
    }
    counts
}

fn closed_position(outcome: &PaperOutcome) -> Option<ClosedPosition> {
    match *outcome {
        PaperOutcome::Closed { entry, exit, .. } => Some(ClosedPosition { entry, exit }),
        _ => None,
    }
}

fn unresolved_cost(outcome: &PaperOutcome) -> Option<u128> {
    match outcome {
        PaperOutcome::Unevaluable {
            entry: Some(entry), ..
        } => Some(entry.sol_lamports.into()),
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
fn peak_exposure(outcomes: &[PaperOutcome]) -> u128 {
    let mut buys: Vec<(u64, u128)> = Vec::new();
    let mut sales: Vec<(u64, u128)> = Vec::new();
    for outcome in outcomes {
        match outcome {
            PaperOutcome::Open { entry, .. } => buys.push((entry.at, entry.sol_lamports.into())),
            PaperOutcome::Closed { entry, exit, .. } => {
                buys.push((entry.at, entry.sol_lamports.into()));
                sales.push((exit.at, entry.sol_lamports.into()));
            }
            PaperOutcome::Pending | PaperOutcome::Unevaluable { .. } => {}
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
