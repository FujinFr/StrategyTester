//! The simulation itself: one pass over the snapshots, no I/O, no clock (`now` is an input).

use crate::curve::{CurveState, FULL_BPS, SellQuote};
use crate::error::CoreError;

use super::config::ValidPaperConfig;
use super::outcome::{CurvePoint, ExitReason, Fill, Leg, Mark, PaperOutcome, Unevaluable};

/// Simulates one paper position opened on a signal at `signal_at`, as known at `now`.
///
/// - **Settled view**: only the snapshots up to `settled = now − max_ingest_lag_secs` are read,
///   and `settled` plays the role of "now" everywhere below. Every snapshot up to `settled` has
///   arrived, so a later call can only add snapshots after it: an outcome, once returned, is never
///   changed by a snapshot ingested late.
/// - `points`: the token's curve snapshots in time order (non-decreasing `at`; for two equal
///   instants the later one in the slice wins, the earlier one is never read). Points after
///   `settled` are ignored wherever they sit in the slice: they are not known yet, and reading
///   them would be look-ahead. The order is checked on the known points only, so nothing after
///   `settled` can change the outcome.
/// - A missing or stale curve at an execution instant `t` is final only once `settled` ≥
///   `t + max_curve_age_secs`: before that the position stays `Pending` (entry) or
///   `Open { pending_exit }` (exit). Defence in depth on top of the settled view: the ingestion
///   lag is a hypothesis, and this window only delays the rare "no curve" outcomes.
/// - Every execution happens `latency_secs` after its decision, on the latest snapshot at or
///   before that instant, if it is at most `max_curve_age_secs` old.
/// - Exits are judged on each snapshot after the entry: the SOL a full sell would return there.
///
/// The position's own trades are not replayed into later snapshots (the market is replayed as
/// observed): with a position small against the curve, its impact on later prices is ignored.
/// Only the SOL our buy put in the curve is added back to `real_sol_reserves` when the position
/// is valued or sold ([`with_our_sol`]): without it a dump, or a young curve, could not "pay"
/// the sell and the worst outcomes would vanish into `Unevaluable` instead of a stop loss.
///
/// Known bias, for the metrics (spec § 12): a curve that graduates (`CurveComplete`) while the
/// position is open ends it as `Unevaluable { entry: Some(_) }`. A graduation is almost always a
/// pump, so with sparse snapshots a winner can graduate before a snapshot shows its take profit,
/// and drop out of the stats. Count these outcomes apart (never as a total loss, never as a win):
/// pricing them needs the AMM the token moved to.
pub fn simulate(
    points: &[CurvePoint],
    signal_at: u64,
    now: u64,
    config: &ValidPaperConfig,
) -> PaperOutcome {
    let settled: u64 = now.saturating_sub(config.max_ingest_lag_secs);
    // Filtered, not cut at the first later point: in an unsorted slice a known point may sit after
    // a later one, and cutting there would drop it silently instead of reporting the disorder.
    let known: Vec<CurvePoint> = points
        .iter()
        .copied()
        .filter(|point| point.at <= settled)
        .collect();
    let known: &[CurvePoint] = &known;
    if !known.is_sorted_by_key(|point| point.at) {
        return unevaluable(None, Unevaluable::UnsortedSnapshots);
    }

    let Some(entry_at) = signal_at.checked_add(config.latency_secs) else {
        return unpriceable(None, Leg::Entry, CoreError::Overflow);
    };
    if entry_at > settled {
        return PaperOutcome::Pending;
    }
    let entry: Fill = match buy_at(known, entry_at, config) {
        Ok(fill) => fill,
        Err(reason) if may_still_arrive(reason, entry_at, settled, config) => {
            return PaperOutcome::Pending;
        }
        Err(reason) => return unevaluable(None, reason),
    };

    match watch(known, &entry, settled, config) {
        Watch::Holding(mark) => PaperOutcome::Open {
            entry,
            mark,
            pending_exit: None,
        },
        Watch::Decided {
            reason,
            decided_at,
            mark,
        } => close(
            known,
            Decision {
                entry,
                reason,
                decided_at,
                mark,
            },
            settled,
            config,
        ),
        Watch::Failed(reason) => unevaluable(Some(entry), reason),
    }
}

/// What happened between the entry and the settled instant.
enum Watch {
    /// No exit decided yet; the latest value if a snapshot followed the entry.
    Holding(Option<Mark>),
    /// An exit was decided at `decided_at`; `mark` is the latest value seen until then.
    Decided {
        reason: ExitReason,
        decided_at: u64,
        mark: Option<Mark>,
    },
    /// A snapshot after the entry made the position unpriceable (curve complete, bad state).
    Failed(Unevaluable),
}

/// Walks the snapshots after the entry and returns the first exit decision, if any.
fn watch(known: &[CurvePoint], entry: &Fill, settled: u64, config: &ValidPaperConfig) -> Watch {
    // Saturating: a deadline past u64::MAX is simply never reached.
    let deadline: u64 = entry.at.saturating_add(config.max_duration_secs);
    // Value and thresholds are compared in lamports × 10 000: no division, so no rounding
    // (a floored take profit would fire up to 1 lamport early).
    let cost: u128 = u128::from(entry.sol_lamports);
    let take_profit: u128 = cost * u128::from(FULL_BPS + u64::from(config.take_profit_bps));
    let stop_loss: u128 = cost * u128::from(FULL_BPS - u64::from(config.stop_loss_bps));

    let mut mark: Option<Mark> = None;
    let after_entry: usize = known.partition_point(|point| point.at <= entry.at);
    let watched: &[CurvePoint] = &known[after_entry..];
    for (k, point) in watched.iter().enumerate() {
        if point.at >= deadline {
            break;
        }
        // Two snapshots at the same instant: the later one in the slice replaces this one (the
        // rule `curve_at` applies too), so this one is never judged.
        if watched.get(k + 1).is_some_and(|next| next.at == point.at) {
            continue;
        }
        let value: u64 = match value_of(&point.state, entry, config) {
            Ok(value) => value,
            Err(reason) => return Watch::Failed(reason),
        };
        mark = Some(Mark {
            at: point.at,
            value_lamports: value,
        });
        let scaled: u128 = u128::from(value) * u128::from(FULL_BPS);
        let reason: Option<ExitReason> = if scaled >= take_profit {
            Some(ExitReason::TakeProfit)
        } else if scaled <= stop_loss {
            Some(ExitReason::StopLoss)
        } else {
            None
        };
        if let Some(reason) = reason {
            return Watch::Decided {
                reason,
                decided_at: point.at,
                mark,
            };
        }
    }
    if deadline <= settled {
        Watch::Decided {
            reason: ExitReason::MaxDuration,
            decided_at: deadline,
            mark,
        }
    } else {
        Watch::Holding(mark)
    }
}

/// An exit decision waiting for its execution.
struct Decision {
    entry: Fill,
    reason: ExitReason,
    decided_at: u64,
    mark: Option<Mark>,
}

/// Executes a decided exit `latency_secs` later, or reports it as pending.
fn close(
    known: &[CurvePoint],
    decision: Decision,
    settled: u64,
    config: &ValidPaperConfig,
) -> PaperOutcome {
    let Decision {
        entry,
        reason,
        decided_at,
        mark,
    } = decision;
    let Some(exit_at) = decided_at.checked_add(config.latency_secs) else {
        return unpriceable(Some(entry), Leg::Exit, CoreError::Overflow);
    };
    if exit_at > settled {
        return PaperOutcome::Open {
            entry,
            mark,
            pending_exit: Some(reason),
        };
    }
    match sell_at(known, exit_at, &entry, config) {
        Ok(exit) => PaperOutcome::Closed {
            entry,
            exit,
            reason,
            pnl_lamports: i128::from(exit.sol_lamports) - i128::from(entry.sol_lamports),
        },
        Err(failure) if may_still_arrive(failure, exit_at, settled, config) => PaperOutcome::Open {
            entry,
            mark,
            pending_exit: Some(reason),
        },
        Err(failure) => unevaluable(Some(entry), failure),
    }
}

/// A missing or stale curve at `at` may still be filled by a snapshot ingested late, until the
/// freshness window after `at` has passed. Other failures (complete curve, bad state) are final.
fn may_still_arrive(reason: Unevaluable, at: u64, settled: u64, config: &ValidPaperConfig) -> bool {
    matches!(
        reason,
        Unevaluable::NoCurve { .. } | Unevaluable::StaleCurve { .. }
    ) && settled < at.saturating_add(config.max_curve_age_secs)
}

/// Buys `position_lamports` on the curve as it stood at `at`.
fn buy_at(known: &[CurvePoint], at: u64, config: &ValidPaperConfig) -> Result<Fill, Unevaluable> {
    let point: &CurvePoint = curve_at(known, at, Leg::Entry, config)?;
    let quote = point
        .state
        .buy_quote(config.position_lamports, config.fees)
        .map_err(|error| priced_error(Leg::Entry, error))?;
    Ok(Fill {
        at,
        curve_at: point.at,
        sol_lamports: config.position_lamports,
        tokens: quote.tokens_out,
        curve_lamports: quote.net_sol,
    })
}

/// Sells the entry's tokens on the curve as it stood at `at`.
fn sell_at(
    known: &[CurvePoint],
    at: u64,
    entry: &Fill,
    config: &ValidPaperConfig,
) -> Result<Fill, Unevaluable> {
    let point: &CurvePoint = curve_at(known, at, Leg::Exit, config)?;
    let quote: SellQuote = sell_quote(&point.state, entry, config)?;
    Ok(Fill {
        at,
        curve_at: point.at,
        sol_lamports: quote.net_sol,
        tokens: entry.tokens,
        curve_lamports: quote.gross_sol,
    })
}

/// The latest snapshot at or before `at`, if it is fresh enough to price an execution there.
fn curve_at<'a>(
    known: &'a [CurvePoint],
    at: u64,
    leg: Leg,
    config: &ValidPaperConfig,
) -> Result<&'a CurvePoint, Unevaluable> {
    let index: usize = known.partition_point(|point| point.at <= at);
    let point: &CurvePoint = index
        .checked_sub(1)
        .map(|last| &known[last])
        .ok_or(Unevaluable::NoCurve { leg })?;
    if at - point.at > config.max_curve_age_secs {
        return Err(Unevaluable::StaleCurve {
            leg,
            curve_at: point.at,
        });
    }
    Ok(point)
}

/// SOL a full sell of the entry's tokens would return on `state`, after fees.
fn value_of(
    state: &CurveState,
    entry: &Fill,
    config: &ValidPaperConfig,
) -> Result<u64, Unevaluable> {
    sell_quote(state, entry, config).map(|quote| quote.net_sol)
}

/// A full sell of the entry's tokens on `state` with our own SOL back in its real reserves.
fn sell_quote(
    state: &CurveState,
    entry: &Fill,
    config: &ValidPaperConfig,
) -> Result<SellQuote, Unevaluable> {
    with_our_sol(state, entry)
        .sell_quote(entry.tokens, config.fees)
        .map_err(|error| priced_error(Leg::Exit, error))
}

/// `state` as it would be had our buy really happened, for the reserves check only: the SOL our
/// buy put in the curve is there to pay us back. Prices (virtual reserves) are left as observed.
fn with_our_sol(state: &CurveState, entry: &Fill) -> CurveState {
    CurveState {
        real_sol_reserves: state.real_sol_reserves.saturating_add(entry.curve_lamports),
        ..*state
    }
}

/// A curve that graduated is its own reason; any other refusal of the maths is `Unpriceable`.
fn priced_error(leg: Leg, error: CoreError) -> Unevaluable {
    match error {
        CoreError::CurveComplete => Unevaluable::CurveComplete { leg },
        error => Unevaluable::Unpriceable { leg, error },
    }
}

fn unevaluable(entry: Option<Fill>, reason: Unevaluable) -> PaperOutcome {
    PaperOutcome::Unevaluable { entry, reason }
}

fn unpriceable(entry: Option<Fill>, leg: Leg, error: CoreError) -> PaperOutcome {
    unevaluable(entry, Unevaluable::Unpriceable { leg, error })
}
