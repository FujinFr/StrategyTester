use std::num::NonZeroU64;

use super::{Drawdown, MIN_CLOSED_POSITIONS, OutcomeCounts, Performance, PositionResult};
use crate::error::CoreError;
use crate::paper::{ExitReason, Fill, Leg, PaperOutcome, Unevaluable};

const CAPITAL: NonZeroU64 = NonZeroU64::new(1_000).unwrap();

/// The same call on what the simulation returns: the conversion is tested along with the results.
fn summarize(outcomes: &[PaperOutcome], initial_capital_lamports: NonZeroU64) -> Performance {
    let positions: Vec<PositionResult> = outcomes.iter().map(PositionResult::from).collect();
    super::summarize(&positions, initial_capital_lamports)
}

fn fill(at: u64, sol_lamports: u64) -> Fill {
    Fill {
        at,
        curve_at: at,
        sol_lamports,
        tokens: 1,
        curve_lamports: sol_lamports,
    }
}

/// Bought at `bought_at` for `cost`, sold at `sold_at` for `received`.
fn closed(bought_at: u64, cost: u64, sold_at: u64, received: u64) -> PaperOutcome {
    PaperOutcome::Closed {
        entry: fill(bought_at, cost),
        exit: fill(sold_at, received),
        reason: ExitReason::MaxDuration,
        pnl_lamports: i128::from(received) - i128::from(cost),
    }
}

fn open(bought_at: u64, cost: u64) -> PaperOutcome {
    PaperOutcome::Open {
        entry: fill(bought_at, cost),
        mark: None,
        pending_exit: None,
    }
}

fn unevaluable(cost: Option<u64>, reason: Unevaluable) -> PaperOutcome {
    PaperOutcome::Unevaluable {
        entry: cost.map(|cost| fill(0, cost)),
        reason,
    }
}

#[test]
fn nothing_closed_gives_no_ratio_instead_of_a_zero() {
    let result = summarize(&[PaperOutcome::Pending, open(0, 100)], CAPITAL);
    assert_eq!(result.win_rate_bps, None);
    assert_eq!(result.expectancy_lamports, None);
    assert_eq!(result.profit_factor_bps, None);
    assert_eq!(result.max_drawdown, Drawdown::default());
    assert!(result.sample_too_small);
}

#[test]
fn the_results_of_a_small_set_are_exact() {
    // +50, −20, −10, 0
    let result = summarize(
        &[
            closed(0, 100, 10, 150),
            closed(20, 100, 30, 80),
            closed(40, 100, 50, 90),
            closed(60, 100, 70, 100),
        ],
        CAPITAL,
    );
    assert_eq!((result.wins, result.losses), (1, 2));
    assert_eq!(result.net_pnl_lamports, 20);
    assert_eq!(result.win_rate_bps, Some(2_500)); // the flat one is not a win
    assert_eq!(result.expectancy_lamports, Some(5)); // the flat one counts
    assert_eq!(result.profit_factor_bps, Some(16_666)); // 50 / 30
    // Peak 1 050, then 1 020
    assert_eq!(
        result.max_drawdown,
        Drawdown {
            lamports: 30,
            bps: 285
        }
    );
    assert_eq!(result.peak_exposure_lamports, 100);
}

#[test]
fn a_negative_expectancy_is_rounded_towards_the_loss() {
    let result = summarize(&[closed(0, 10, 1, 9), closed(0, 10, 1, 10)], CAPITAL);
    assert_eq!(result.expectancy_lamports, Some(-1)); // −0.5
}

#[test]
fn a_set_without_a_loss_has_no_profit_factor() {
    let result = summarize(&[closed(0, 100, 1, 150)], CAPITAL);
    assert_eq!(result.win_rate_bps, Some(10_000));
    assert_eq!(result.profit_factor_bps, None);
}

#[test]
fn unevaluable_positions_are_counted_apart_and_change_no_result() {
    let base = [closed(0, 100, 10, 150), closed(20, 100, 30, 80)];
    let mut with_unpriced = base.to_vec();
    with_unpriced.extend([
        unevaluable(None, Unevaluable::NoCurve { leg: Leg::Entry }),
        unevaluable(None, Unevaluable::CurveComplete { leg: Leg::Entry }),
        unevaluable(None, Unevaluable::UnsortedSnapshots),
        unevaluable(Some(40), Unevaluable::CurveComplete { leg: Leg::Exit }),
        unevaluable(
            Some(7),
            Unevaluable::StaleCurve {
                leg: Leg::Exit,
                curve_at: 3,
            },
        ),
        unevaluable(
            Some(2),
            Unevaluable::Unpriceable {
                leg: Leg::Exit,
                error: CoreError::Overflow,
            },
        ),
    ]);
    let result = summarize(&with_unpriced, CAPITAL);
    assert_eq!(
        result.counts,
        OutcomeCounts {
            closed: 2,
            corrupted: 1,
            never_entered: 2,
            graduated: 1,
            exit_unpriced: 2,
            ..Default::default()
        }
    );
    assert_eq!(result.unresolved_lamports, 49);
    let expected = Performance {
        counts: result.counts,
        unresolved_lamports: 49,
        ..summarize(&base, CAPITAL)
    };
    assert_eq!(result, expected);
}

#[test]
fn the_order_of_the_outcomes_changes_nothing() {
    let mut outcomes = vec![
        closed(0, 100, 50, 20),
        closed(5, 200, 9, 300),
        open(8, 30),
        closed(10, 100, 60, 170),
    ];
    let expected = summarize(&outcomes, CAPITAL);
    assert_eq!(expected.peak_exposure_lamports, 330);
    outcomes.reverse();
    assert_eq!(summarize(&outcomes, CAPITAL), expected);
    outcomes.swap(0, 2);
    assert_eq!(summarize(&outcomes, CAPITAL), expected);
}

#[test]
fn the_drawdown_follows_the_exits_not_the_entries() {
    // Bought first, sold last: the capital goes 1 100 then 1 000.
    let result = summarize(&[closed(0, 200, 20, 100), closed(1, 100, 10, 200)], CAPITAL);
    assert_eq!(result.max_drawdown.lamports, 100);
    assert_eq!(result.max_drawdown.bps, 909);
}

#[test]
fn exits_of_the_same_second_are_applied_together() {
    let result = summarize(&[closed(0, 100, 9, 50), closed(0, 100, 9, 150)], CAPITAL);
    assert_eq!(result.max_drawdown, Drawdown::default());
}

#[test]
fn the_largest_fall_in_lamports_and_in_bps_can_differ() {
    // 100 → 50 (50 %), then up to 1 050, then down 100 (9.5 %).
    let result = summarize(
        &[
            closed(0, 50, 1, 0),
            closed(0, 0, 2, 1_000),
            closed(0, 100, 3, 0),
        ],
        NonZeroU64::new(100).unwrap(),
    );
    assert_eq!(
        result.max_drawdown,
        Drawdown {
            lamports: 100,
            bps: 5_000
        }
    );
}

#[test]
fn losses_beyond_the_capital_give_a_fall_above_100_percent() {
    let ruined = summarize(&[closed(0, 300, 1, 0)], NonZeroU64::new(100).unwrap());
    assert_eq!(ruined.max_drawdown.bps, 30_000);
}

#[test]
fn a_sale_dated_before_its_buy_does_not_panic() {
    let result = summarize(&[closed(9, 100, 1, 50), closed(5, 10, 6, 10)], CAPITAL);
    assert_eq!(result.net_pnl_lamports, -50);
}

#[test]
fn the_peak_exposure_adds_what_is_held_at_the_same_time() {
    // 100 over [0, 10], 40 over [10, 20] (overlap at 10), 70 from 21 on (still open).
    let result = summarize(
        &[
            closed(0, 100, 10, 1),
            closed(10, 40, 20, 1),
            open(21, 70),
            unevaluable(Some(999), Unevaluable::CurveComplete { leg: Leg::Exit }),
        ],
        CAPITAL,
    );
    assert_eq!(result.peak_exposure_lamports, 140);
}

#[test]
fn u64_amounts_do_not_overflow() {
    let result = summarize(
        &[closed(0, 0, 1, u64::MAX), closed(0, u64::MAX, 2, 0)],
        NonZeroU64::MAX,
    );
    assert_eq!(result.net_pnl_lamports, 0);
    assert_eq!(result.profit_factor_bps, Some(10_000));
    assert_eq!(result.max_drawdown.bps, 5_000);
}

#[test]
fn the_sample_warning_stops_at_the_threshold() {
    let enough = vec![closed(0, 10, 1, 11); MIN_CLOSED_POSITIONS as usize];
    assert!(!summarize(&enough, CAPITAL).sample_too_small);
    assert!(summarize(&enough[1..], CAPITAL).sample_too_small);
}

#[test]
fn an_empty_set_is_all_zeros_and_no_ratio() {
    let result = summarize(&[], CAPITAL);
    assert_eq!(result.counts, OutcomeCounts::default());
    assert_eq!(result.expectancy_lamports, None);
    assert_eq!(result.peak_exposure_lamports, 0);
}

#[test]
fn a_set_of_losses_has_a_profit_factor_of_zero() {
    let result = summarize(&[closed(0, 100, 1, 40)], CAPITAL);
    assert_eq!(result.win_rate_bps, Some(0));
    assert_eq!(result.profit_factor_bps, Some(0));
}
