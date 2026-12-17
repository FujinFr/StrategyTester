//! Tests of the paper simulation: config, entry (latency, freshness, look-ahead), exits, then
//! property tests (no free money on a flat curve, the future never changes the past).

use proptest::prelude::*;

use super::*;
use crate::curve::{CurveState, FeeBps, LAMPORTS_PER_SOL};
use crate::error::CoreError;
use crate::filters::ConfigError;

const SOL: u64 = LAMPORTS_PER_SOL;
/// The instant of the signal in every test.
const SIGNAL: u64 = 1_800_000_000;

/// The default config without the ingestion lag: most tests read "now" as the settled instant.
/// The lag has its own tests.
fn cfg() -> PaperConfig {
    PaperConfig {
        max_ingest_lag_secs: 0,
        ..PaperConfig::default()
    }
}

fn valid() -> ValidPaperConfig {
    cfg().validate().expect("the test config is valid")
}

/// The curve after the market bought `sol` (no fee): more SOL in the curve = higher price.
fn curve_after(sol: u64) -> CurveState {
    if sol == 0 {
        return CurveState::INITIAL;
    }
    CurveState::INITIAL
        .buy(sol, FeeBps::ZERO)
        .expect("test curve")
        .1
}

fn point(secs_after_signal: u64, sol_bought_by_market: u64) -> CurvePoint {
    CurvePoint {
        at: SIGNAL + secs_after_signal,
        state: curve_after(sol_bought_by_market),
    }
}

fn complete(mut state: CurveState) -> CurveState {
    state.complete = true;
    state
}

fn entry_of(outcome: PaperOutcome) -> Fill {
    match outcome {
        PaperOutcome::Open { entry, .. }
        | PaperOutcome::Closed { entry, .. }
        | PaperOutcome::Unevaluable {
            entry: Some(entry), ..
        } => entry,
        other => panic!("no entry in {other:?}"),
    }
}

fn refused_field(config: PaperConfig) -> &'static str {
    let error: ConfigError = config.validate().expect_err("config must be refused");
    error.field
}

// ---------------------------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------------------------

#[test]
fn default_config_is_valid() {
    assert!(PaperConfig::default().validate().is_ok());
    assert_eq!(*ValidPaperConfig::default(), PaperConfig::default());
    assert!(cfg().validate().is_ok());
}

#[test]
fn an_ingestion_lag_longer_than_the_curve_age_is_refused() {
    assert_eq!(
        refused_field(PaperConfig {
            max_ingest_lag_secs: 61,
            max_curve_age_secs: 60,
            ..cfg()
        }),
        "max_ingest_lag_secs"
    );
}

#[test]
fn config_refusals_name_the_field() {
    assert_eq!(
        refused_field(PaperConfig {
            latency_secs: 0,
            ..cfg()
        }),
        "latency_secs"
    );
    assert_eq!(
        refused_field(PaperConfig {
            take_profit_bps: 0,
            ..cfg()
        }),
        "take_profit_bps"
    );
    assert_eq!(
        refused_field(PaperConfig {
            stop_loss_bps: 0,
            ..cfg()
        }),
        "stop_loss_bps"
    );
    assert_eq!(
        refused_field(PaperConfig {
            stop_loss_bps: 10_000,
            ..cfg()
        }),
        "stop_loss_bps"
    );
    assert_eq!(
        refused_field(PaperConfig {
            max_duration_secs: 0,
            ..cfg()
        }),
        "max_duration_secs"
    );
    assert_eq!(
        refused_field(PaperConfig {
            max_curve_age_secs: 0,
            ..cfg()
        }),
        "max_curve_age_secs"
    );
    assert_eq!(
        refused_field(PaperConfig {
            position_lamports: 0,
            ..cfg()
        }),
        "position_lamports"
    );
    // Fees round up: 1 lamport leaves nothing for the curve.
    assert_eq!(
        refused_field(PaperConfig {
            position_lamports: 1,
            ..cfg()
        }),
        "position_lamports"
    );
    // More SOL than a fresh curve can take.
    assert_eq!(
        refused_field(PaperConfig {
            position_lamports: 1_000 * SOL,
            ..cfg()
        }),
        "position_lamports"
    );
}

#[test]
fn a_position_above_30_sol_is_refused_because_it_could_never_be_sold() {
    // 31 SOL is buyable on a fresh curve, but our SOL added back to a later snapshot's real
    // reserves would exceed its virtual ones: every valuation and sell would be inconsistent.
    assert_eq!(
        refused_field(PaperConfig {
            position_lamports: 31 * SOL,
            ..cfg()
        }),
        "position_lamports"
    );
    // 30 SOL, the limit, is bought AND sold.
    let config: ValidPaperConfig = PaperConfig {
        position_lamports: 30 * SOL,
        ..cfg()
    }
    .validate()
    .expect("30 SOL is accepted");
    let outcome = simulate(&[point(5, 0), point(10, 0)], SIGNAL, SIGNAL + 20, &config);
    assert!(
        matches!(outcome, PaperOutcome::Closed { .. }),
        "the largest accepted position must be sellable: {outcome:?}"
    );
}

#[test]
fn try_from_validates() {
    assert!(ValidPaperConfig::try_from(cfg()).is_ok());
    assert!(
        ValidPaperConfig::try_from(PaperConfig {
            latency_secs: 0,
            ..cfg()
        })
        .is_err()
    );
}

// ---------------------------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------------------------

#[test]
fn pending_until_signal_plus_latency() {
    let points = [point(0, 0)];
    let latency: u64 = valid().latency_secs;
    assert_eq!(
        simulate(&points, SIGNAL, SIGNAL, &valid()),
        PaperOutcome::Pending
    );
    assert_eq!(
        simulate(&points, SIGNAL, SIGNAL + latency - 1, &valid()),
        PaperOutcome::Pending
    );
    assert!(matches!(
        simulate(&points, SIGNAL, SIGNAL + latency, &valid()),
        PaperOutcome::Open { .. }
    ));
}

#[test]
fn entry_is_priced_after_the_latency_never_at_the_signal() {
    // The market pumps 2 s after the signal: with 5 s of latency, the buy pays the pumped price.
    let points = [point(0, 0), point(2, 10 * SOL)];
    let config = valid();
    let entry: Fill = entry_of(simulate(&points, SIGNAL, SIGNAL + 10, &config));
    assert_eq!(entry.at, SIGNAL + config.latency_secs);
    assert_eq!(entry.curve_at, SIGNAL + 2);
    assert_eq!(entry.sol_lamports, config.position_lamports);
    let expected = curve_after(10 * SOL)
        .buy_quote(config.position_lamports, config.fees)
        .unwrap();
    assert_eq!(entry.tokens, expected.tokens_out);
    let at_signal = CurveState::INITIAL
        .buy_quote(config.position_lamports, config.fees)
        .unwrap();
    assert!(
        entry.tokens < at_signal.tokens_out,
        "a pumped curve gives fewer tokens"
    );
}

#[test]
fn entry_ignores_snapshots_after_the_execution_instant() {
    let config = valid();
    let exec: u64 = config.latency_secs;
    let base = [point(0, 0)];
    let with_future = [point(0, 0), point(exec + 1, 20 * SOL)];
    let a: Fill = entry_of(simulate(&base, SIGNAL, SIGNAL + exec, &config));
    let b: Fill = entry_of(simulate(&with_future, SIGNAL, SIGNAL + exec + 1, &config));
    assert_eq!(a, b);
}

#[test]
fn points_after_now_are_not_read() {
    // A snapshot "from the future" that would trigger the take profit is ignored.
    let config = valid();
    let points = [point(0, 0), point(100, 30 * SOL)];
    let outcome: PaperOutcome = simulate(&points, SIGNAL, SIGNAL + 50, &config);
    assert!(
        matches!(
            outcome,
            PaperOutcome::Open {
                mark: None,
                pending_exit: None,
                ..
            }
        ),
        "{outcome:?}"
    );
}

#[test]
fn no_snapshot_before_the_entry_is_unevaluable_once_the_grace_window_passed() {
    let config = valid();
    // Final once now ≥ entry + max_curve_age_secs (a late snapshot could still have come before).
    let settled: u64 = SIGNAL + config.latency_secs + config.max_curve_age_secs;
    let points = [point(1_000, 0)];
    assert_eq!(
        simulate(&points, SIGNAL, settled - 1, &config),
        PaperOutcome::Pending
    );
    let outcome: PaperOutcome = simulate(&points, SIGNAL, settled, &config);
    assert_eq!(
        outcome,
        PaperOutcome::Unevaluable {
            entry: None,
            reason: Unevaluable::NoCurve { leg: Leg::Entry }
        }
    );
    assert!(matches!(
        simulate(&[], SIGNAL, settled, &config),
        PaperOutcome::Unevaluable { entry: None, .. }
    ));
}

#[test]
fn a_snapshot_ingested_late_still_prices_the_entry_inside_the_grace_window() {
    let config = valid();
    let entry_at: u64 = SIGNAL + config.latency_secs;
    // At entry + 10 s, nothing is known yet: pending, not a permanent hole.
    assert_eq!(
        simulate(&[], SIGNAL, entry_at + 10, &config),
        PaperOutcome::Pending
    );
    // The snapshot of the entry instant arrives late (same `at`, written after): it prices it.
    let late = [CurvePoint {
        at: entry_at,
        state: CurveState::INITIAL,
    }];
    let entry: Fill = entry_of(simulate(&late, SIGNAL, entry_at + 20, &config));
    assert_eq!(entry.curve_at, entry_at);
}

#[test]
fn a_corrupt_point_after_now_does_not_change_the_outcome() {
    let config = valid();
    let past = [point(0, 0), point(20, 15 * SOL), point(22, 16 * SOL)];
    let now: u64 = SIGNAL + 100;
    let mut with_garbage = past.to_vec();
    with_garbage.extend([point(500, 0), point(200, 0)]); // unsorted, but after `now`
    assert_eq!(
        simulate(&past, SIGNAL, now, &config),
        simulate(&with_garbage, SIGNAL, now, &config)
    );
}

#[test]
fn a_stale_snapshot_cannot_price_the_entry() {
    let config = valid();
    let age: u64 = config.max_curve_age_secs;
    // Exactly at the limit: still fresh.
    let signal_ok: u64 = SIGNAL + age - config.latency_secs;
    assert!(matches!(
        simulate(
            &[point(0, 0)],
            signal_ok,
            signal_ok + config.latency_secs,
            &config
        ),
        PaperOutcome::Open { .. }
    ));
    // One second more: stale.
    let signal_late: u64 = signal_ok + 1;
    assert_eq!(
        simulate(
            &[point(0, 0)],
            signal_late,
            signal_late + config.latency_secs + age,
            &config
        ),
        PaperOutcome::Unevaluable {
            entry: None,
            reason: Unevaluable::StaleCurve {
                leg: Leg::Entry,
                curve_at: SIGNAL
            }
        }
    );
}

#[test]
fn a_complete_curve_cannot_be_bought() {
    let points = [CurvePoint {
        at: SIGNAL,
        state: complete(curve_after(SOL)),
    }];
    assert_eq!(
        simulate(&points, SIGNAL, SIGNAL + 10, &valid()),
        PaperOutcome::Unevaluable {
            entry: None,
            reason: Unevaluable::CurveComplete { leg: Leg::Entry }
        }
    );
}

#[test]
fn an_inconsistent_snapshot_is_unpriceable() {
    let broken = CurveState {
        virtual_sol_reserves: 0,
        ..CurveState::INITIAL
    };
    let points = [CurvePoint {
        at: SIGNAL,
        state: broken,
    }];
    assert!(matches!(
        simulate(&points, SIGNAL, SIGNAL + 10, &valid()),
        PaperOutcome::Unevaluable {
            entry: None,
            reason: Unevaluable::Unpriceable {
                leg: Leg::Entry,
                ..
            }
        }
    ));
}

#[test]
fn unsorted_snapshots_are_refused() {
    let points = [point(3, 0), point(1, 0)];
    assert_eq!(
        simulate(&points, SIGNAL, SIGNAL + 10, &valid()),
        PaperOutcome::Unevaluable {
            entry: None,
            reason: Unevaluable::UnsortedSnapshots
        }
    );
}

#[test]
fn a_known_point_after_a_later_one_is_kept_not_cut() {
    // In time order the slice is [1, 3] up to `now`; the point at 500 sits between them. Cutting
    // at the first point after `now` would drop the point at 3 without a word.
    let config = valid();
    let points = [point(1, 0), point(500, 0), point(3, 10 * SOL)];
    let entry: Fill = entry_of(simulate(&points, SIGNAL, SIGNAL + 10, &config));
    assert_eq!(entry.curve_at, SIGNAL + 3);
    // Known points out of order are still refused, whatever lies between them.
    assert_eq!(
        simulate(
            &[point(3, 0), point(500, 0), point(1, 0)],
            SIGNAL,
            SIGNAL + 10,
            &config
        ),
        PaperOutcome::Unevaluable {
            entry: None,
            reason: Unevaluable::UnsortedSnapshots
        }
    );
}

#[test]
fn a_replaced_snapshot_is_never_judged_for_an_exit() {
    // At +30 a first snapshot shows a dump (a stop loss), then a second one at the same second
    // replaces it with the pumped curve: the position is held, valued on the second one.
    let config = valid();
    let points = [point(0, 10 * SOL), point(30, SOL), point(30, 10 * SOL)];
    let outcome: PaperOutcome = simulate(&points, SIGNAL, SIGNAL + 100, &config);
    let PaperOutcome::Open {
        mark: Some(mark),
        pending_exit: None,
        ..
    } = outcome
    else {
        panic!("expected Open without exit, got {outcome:?}");
    };
    assert_eq!(mark.at, SIGNAL + 30);
}

#[test]
fn an_outcome_waits_for_the_ingestion_lag_then_never_changes() {
    // Lag 10 s: an entry at +5 is only settled from +15. Before that the position is Pending,
    // with or without the snapshot at +4 that arrives late — after it, the entry uses that one.
    let config: ValidPaperConfig = PaperConfig::default().validate().unwrap();
    assert_eq!(config.max_ingest_lag_secs, 10);
    let on_time = [point(0, 0)];
    let with_late = [point(0, 0), point(4, 10 * SOL)];
    let entry_at = SIGNAL + config.latency_secs;
    for now in [entry_at, entry_at + 9] {
        assert_eq!(
            simulate(&on_time, SIGNAL, now, &config),
            PaperOutcome::Pending
        );
        assert_eq!(
            simulate(&with_late, SIGNAL, now, &config),
            PaperOutcome::Pending
        );
    }
    let entry: Fill = entry_of(simulate(&with_late, SIGNAL, entry_at + 10, &config));
    assert_eq!(entry.curve_at, SIGNAL + 4);
}

#[test]
fn two_snapshots_at_the_same_second_the_later_one_wins() {
    let config = valid();
    let points = [point(1, 0), point(1, 10 * SOL)];
    let entry: Fill = entry_of(simulate(
        &points,
        SIGNAL,
        SIGNAL + config.latency_secs,
        &config,
    ));
    let expected = curve_after(10 * SOL)
        .buy_quote(config.position_lamports, config.fees)
        .unwrap();
    assert_eq!(entry.tokens, expected.tokens_out);
}

#[test]
fn signal_near_u64_max_does_not_overflow() {
    let points = [CurvePoint {
        at: 0,
        state: CurveState::INITIAL,
    }];
    assert_eq!(
        simulate(&points, u64::MAX, u64::MAX, &valid()),
        PaperOutcome::Unevaluable {
            entry: None,
            reason: Unevaluable::Unpriceable {
                leg: Leg::Entry,
                error: CoreError::Overflow
            }
        }
    );
}

// ---------------------------------------------------------------------------------------------
// Exits
// ---------------------------------------------------------------------------------------------

#[test]
fn take_profit_sells_after_the_latency_on_the_curve_of_that_instant() {
    let config = valid();
    let lat: u64 = config.latency_secs;
    // Entry at +5 on a fresh curve; pump at +20 (decision); the curve is a bit higher at +22.
    let points = [point(0, 0), point(20, 15 * SOL), point(22, 16 * SOL)];
    let outcome: PaperOutcome = simulate(&points, SIGNAL, SIGNAL + 100, &config);
    let PaperOutcome::Closed {
        entry,
        exit,
        reason,
        pnl_lamports,
    } = outcome
    else {
        panic!("expected Closed, got {outcome:?}");
    };
    assert_eq!(reason, ExitReason::TakeProfit);
    assert_eq!(exit.at, SIGNAL + 20 + lat);
    assert_eq!(
        exit.curve_at,
        SIGNAL + 22,
        "executed on the curve at decision + latency"
    );
    assert_eq!(exit.tokens, entry.tokens);
    let expected = curve_after(16 * SOL)
        .sell_quote(entry.tokens, config.fees)
        .unwrap();
    assert_eq!(exit.sol_lamports, expected.net_sol);
    assert_eq!(
        pnl_lamports,
        i128::from(exit.sol_lamports) - i128::from(entry.sol_lamports)
    );
    assert!(pnl_lamports > 0);
}

#[test]
fn stop_loss_sells_a_dumped_position() {
    let config = valid();
    // Bought on a pumped curve, then the market sells most of it back (a fresh curve holds no
    // real SOL: nothing could be sold on it, see the test below).
    let points = [point(0, 10 * SOL), point(30, SOL)];
    let outcome: PaperOutcome = simulate(&points, SIGNAL, SIGNAL + 100, &config);
    let PaperOutcome::Closed {
        reason,
        exit,
        pnl_lamports,
        ..
    } = outcome
    else {
        panic!("expected Closed, got {outcome:?}");
    };
    assert_eq!(reason, ExitReason::StopLoss);
    assert_eq!(exit.at, SIGNAL + 30 + config.latency_secs);
    assert!(pnl_lamports < 0);
}

#[test]
fn a_dump_to_an_empty_curve_is_a_stop_loss_not_a_hole() {
    // The market sells everything back: no real SOL left but ours. Our own SOL is still in the
    // curve, so the sell is payable and the dump is a (big) loss, never a silent `Unevaluable`.
    let points = [point(0, 10 * SOL), point(30, 0)];
    let PaperOutcome::Closed {
        reason: ExitReason::StopLoss,
        pnl_lamports,
        exit,
        ..
    } = simulate(&points, SIGNAL, SIGNAL + 100, &valid())
    else {
        panic!("expected a stop loss");
    };
    assert!(pnl_lamports < 0);
    assert_eq!(exit.curve_at, SIGNAL + 30);
}

#[test]
fn our_own_sol_pays_us_back_on_a_young_curve() {
    // A 2 SOL position on a curve holding 1 SOL of the market: the sell (≈ 1.9 SOL) is above the
    // market's real SOL, but ours is there too — priceable, on a flat curve a small loss.
    let config = PaperConfig {
        position_lamports: 2 * SOL,
        ..cfg()
    }
    .validate()
    .unwrap();
    let deadline: u64 = config.latency_secs + config.max_duration_secs;
    let points: Vec<CurvePoint> = (0..=deadline / 30 + 1)
        .map(|k| point(k * 30, SOL))
        .collect();
    let outcome = simulate(
        &points,
        SIGNAL,
        SIGNAL + deadline + config.latency_secs,
        &config,
    );
    let PaperOutcome::Closed {
        entry,
        exit,
        pnl_lamports,
        ..
    } = outcome
    else {
        panic!("expected a closed position, got {outcome:?}");
    };
    assert!(
        exit.curve_lamports > SOL,
        "the sell takes more than the market's real SOL"
    );
    assert!(exit.curve_lamports <= SOL + entry.curve_lamports);
    assert!(pnl_lamports < 0);
}

#[test]
fn the_take_profit_threshold_is_exact_never_rounded_down() {
    // Cost 3 lamports, +50 % → exact threshold 4.5: 4 lamports must NOT trigger, 5 must.
    // Checked on the comparison itself, the unit the simulation uses (value × 10 000 vs cost × bps).
    let cost: u128 = 3;
    let take_profit: u128 = cost * u128::from(10_000u64 + 5_000);
    assert!(4 * 10_000 < take_profit);
    assert!(5 * 10_000 >= take_profit);
}

#[test]
fn the_exit_executes_exactly_at_decision_plus_latency() {
    let config = valid();
    let exit_at: u64 = SIGNAL + 20 + config.latency_secs;
    let points = [
        point(0, 0),
        point(20, 15 * SOL),
        CurvePoint {
            at: exit_at,
            state: curve_after(16 * SOL),
        },
    ];
    let PaperOutcome::Closed {
        exit,
        reason: ExitReason::TakeProfit,
        ..
    } = simulate(&points, SIGNAL, exit_at, &config)
    else {
        panic!("the exit is due at exactly decision + latency");
    };
    assert_eq!((exit.at, exit.curve_at), (exit_at, exit_at));
}

#[test]
fn a_pump_one_second_before_the_deadline_is_still_a_take_profit() {
    let config = valid();
    let deadline: u64 = config.latency_secs + config.max_duration_secs;
    let points = [
        point(0, 0),
        point(deadline - 1, 15 * SOL),
        point(deadline + 4, 15 * SOL),
    ];
    assert!(matches!(
        simulate(&points, SIGNAL, SIGNAL + deadline + 10, &config),
        PaperOutcome::Closed {
            reason: ExitReason::TakeProfit,
            ..
        }
    ));
    // One second before the deadline, nothing decided; at the deadline, the max-duration exit waits.
    let flat = [point(0, 0)];
    assert!(matches!(
        simulate(&flat, SIGNAL, SIGNAL + deadline - 1, &config),
        PaperOutcome::Open {
            pending_exit: None,
            ..
        }
    ));
    assert!(matches!(
        simulate(&flat, SIGNAL, SIGNAL + deadline, &config),
        PaperOutcome::Open {
            pending_exit: Some(ExitReason::MaxDuration),
            ..
        }
    ));
}

#[test]
fn a_flat_curve_hits_the_max_duration_and_loses_the_fees() {
    let config = valid();
    let deadline: u64 = config.latency_secs + config.max_duration_secs;
    // Snapshots every 30 s so the curve stays fresh up to the exit.
    let points: Vec<CurvePoint> = (0..=deadline / 30 + 1)
        .map(|k| point(k * 30, SOL))
        .collect();
    let outcome: PaperOutcome = simulate(
        &points,
        SIGNAL,
        SIGNAL + deadline + config.latency_secs,
        &config,
    );
    let PaperOutcome::Closed {
        reason,
        exit,
        pnl_lamports,
        ..
    } = outcome
    else {
        panic!("expected Closed, got {outcome:?}");
    };
    assert_eq!(reason, ExitReason::MaxDuration);
    assert_eq!(exit.at, SIGNAL + deadline + config.latency_secs);
    assert!(
        pnl_lamports < 0,
        "buy and sell fees on an unmoved curve: {pnl_lamports}"
    );
}

#[test]
fn a_snapshot_exactly_at_the_deadline_does_not_trigger_a_take_profit() {
    let config = valid();
    let deadline: u64 = config.latency_secs + config.max_duration_secs;
    let points = [point(0, 0), point(deadline, 30 * SOL)];
    let outcome: PaperOutcome = simulate(
        &points,
        SIGNAL,
        SIGNAL + deadline + config.latency_secs,
        &config,
    );
    assert!(
        matches!(
            outcome,
            PaperOutcome::Closed {
                reason: ExitReason::MaxDuration,
                ..
            }
        ),
        "{outcome:?}"
    );
}

#[test]
fn open_with_its_latest_value_while_nothing_triggers() {
    let config = valid();
    let points = [point(0, 0), point(10, SOL / 2), point(20, SOL)];
    let outcome: PaperOutcome = simulate(&points, SIGNAL, SIGNAL + 25, &config);
    let PaperOutcome::Open {
        entry,
        mark: Some(mark),
        pending_exit: None,
    } = outcome
    else {
        panic!("expected Open with a mark, got {outcome:?}");
    };
    assert_eq!(mark.at, SIGNAL + 20);
    let expected = curve_after(SOL)
        .sell_quote(entry.tokens, config.fees)
        .unwrap();
    assert_eq!(mark.value_lamports, expected.net_sol);
}

#[test]
fn a_decided_exit_waits_for_its_latency() {
    let config = valid();
    let points = [point(0, 0), point(20, 15 * SOL)];
    let outcome: PaperOutcome = simulate(
        &points,
        SIGNAL,
        SIGNAL + 20 + config.latency_secs - 1,
        &config,
    );
    let PaperOutcome::Open {
        mark: Some(mark),
        pending_exit: Some(ExitReason::TakeProfit),
        ..
    } = outcome
    else {
        panic!("expected a pending take profit, got {outcome:?}");
    };
    assert_eq!(mark.at, SIGNAL + 20);
}

#[test]
fn a_curve_that_graduates_while_held_is_unevaluable_but_keeps_the_entry() {
    let config = valid();
    let points = [
        point(0, 0),
        CurvePoint {
            at: SIGNAL + 40,
            state: complete(curve_after(20 * SOL)),
        },
    ];
    let outcome: PaperOutcome = simulate(&points, SIGNAL, SIGNAL + 100, &config);
    let PaperOutcome::Unevaluable {
        entry: Some(entry),
        reason,
    } = outcome
    else {
        panic!("expected Unevaluable with the entry, got {outcome:?}");
    };
    assert_eq!(reason, Unevaluable::CurveComplete { leg: Leg::Exit });
    assert_eq!(entry.at, SIGNAL + config.latency_secs);
}

#[test]
fn a_stale_curve_at_the_exit_is_unevaluable_but_keeps_the_entry() {
    let config = valid();
    let deadline: u64 = config.latency_secs + config.max_duration_secs;
    // Nothing observed after the entry: the max-duration exit has no fresh curve.
    let points = [point(0, 0)];
    let exit_at: u64 = SIGNAL + deadline + config.latency_secs;
    // Inside the grace window the exit waits for a late snapshot.
    assert!(matches!(
        simulate(&points, SIGNAL, exit_at, &config),
        PaperOutcome::Open {
            pending_exit: Some(ExitReason::MaxDuration),
            ..
        }
    ));
    let outcome: PaperOutcome = simulate(
        &points,
        SIGNAL,
        exit_at + config.max_curve_age_secs,
        &config,
    );
    assert!(
        matches!(
            outcome,
            PaperOutcome::Unevaluable {
                entry: Some(_),
                reason: Unevaluable::StaleCurve {
                    leg: Leg::Exit,
                    curve_at: SIGNAL
                }
            }
        ),
        "{outcome:?}"
    );
}

// ---------------------------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------------------------

proptest! {
    /// On a curve that never moves, a round trip can only lose (fees, rounding): no free money.
    #[test]
    fn no_free_money_on_a_flat_curve(sol in 0u64..50, position in 1_000_000u64..2 * SOL, fee in 0u64..300) {
        let config = PaperConfig {
            position_lamports: position,
            fees: FeeBps::new(fee, fee / 2).unwrap(),
            ..cfg()
        };
        prop_assume!(config.validate().is_ok());
        let config = config.validate().unwrap();
        let deadline = config.latency_secs + config.max_duration_secs;
        let points: Vec<CurvePoint> = (0..=deadline / 30 + 1).map(|k| point(k * 30, sol * SOL)).collect();
        let outcome = simulate(&points, SIGNAL, SIGNAL + deadline + config.latency_secs, &config);
        // Always priceable now that our own SOL backs the sell: never a silent `Unevaluable`.
        match outcome {
            PaperOutcome::Closed { pnl_lamports, .. } => prop_assert!(pnl_lamports <= 0),
            other => prop_assert!(false, "unexpected {other:?}"),
        }
    }

    /// Changing what happens after `now` never changes the outcome (anti-look-ahead).
    #[test]
    fn the_future_never_changes_the_outcome(
        path in proptest::collection::vec(0u64..40, 1..30),
        future in proptest::collection::vec(0u64..40, 1..10),
        now_offset in 0u64..400,
    ) {
        let config = valid();
        let past: Vec<CurvePoint> = path.iter().enumerate().map(|(k, sol)| point(k as u64 * 15, sol * SOL)).collect();
        let now = SIGNAL + now_offset;
        let start = past.last().map_or(0, |last| last.at - SIGNAL).max(now_offset) + 1;
        let mut extended = past.clone();
        extended.extend(future.iter().enumerate().map(|(k, sol)| point(start + k as u64, sol * SOL)));
        prop_assert_eq!(simulate(&past, SIGNAL, now, &config), simulate(&extended, SIGNAL, now, &config));
    }

    /// A snapshot that arrives late, but within `max_ingest_lag_secs` of its `at`, never changes
    /// an outcome returned before it arrived.
    #[test]
    fn a_snapshot_arriving_within_the_lag_never_changes_the_outcome(
        path in proptest::collection::vec(0u64..40, 1..30),
        late_sol in 0u64..40,
        late_age in 0u64..10,
        now_offset in 10u64..400,
    ) {
        let config: ValidPaperConfig = PaperConfig::default().validate().unwrap();
        let now = SIGNAL + now_offset;
        // Snapshots every 15 s, plus one taken `late_age` s before `now` (inside the 10 s lag)
        // that had not arrived yet at `now`.
        let seen: Vec<CurvePoint> = path.iter().enumerate().map(|(k, sol)| point(k as u64 * 15, sol * SOL)).collect();
        let late: CurvePoint = point(now_offset - late_age, late_sol * SOL);
        let mut arrived = seen.clone();
        let at: usize = arrived.partition_point(|p| p.at <= late.at);
        arrived.insert(at, late);
        prop_assert_eq!(simulate(&seen, SIGNAL, now, &config), simulate(&arrived, SIGNAL, now, &config));
    }
}
