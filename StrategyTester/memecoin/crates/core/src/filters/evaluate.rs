//! The decision: run every criterion, collect every reason, keep the worst status.

use super::config::{FilterConfig, ValidConfig};
use super::observation::{Bps, FULL_BPS, FreshnessError, Measured, TokenObservation};
use super::report::{Criterion, FilterReport, Reason, Status};
use crate::error::CoreError;

/// One criterion: reads the observation and returns the reasons it finds (possibly none).
type Check = fn(&TokenObservation, &FilterConfig, u64) -> Vec<Reason>;

/// The criteria, in the order their reasons appear in the report.
/// Adding a filter = writing a `Check` and adding it to this list.
const CHECKS: &[Check] = &[
    check_age,
    check_curve,
    check_buyers,
    check_creator_share,
    check_early_buys,
    check_top_holders,
    check_creator_sells,
    check_authorities,
];

/// Evaluates a token at instant `now` (Unix seconds).
///
/// - **No short-circuit**: all criteria run, so the report explains everything at once.
/// - **The worst reason wins**: one failed eliminatory criterion is enough for `Rejected`,
///   even if other data is missing.
/// - **Missing, stale, future-dated or impossible data gives `Quarantine`**, never a green light.
/// - **`EligiblePaper` vs `Watched`** (the spec does not say): a token that passes every criterion
///   is `Watched` while any value sits within `borderline_margin_bps` of its threshold, and
///   `EligiblePaper` only when every value clears every threshold with that margin.
///   This is the prudent reading: a token that barely passes is observed longer before any
///   paper trade.
///
/// **Clock contract**: `now` must be read *after* the last measurement it is compared with. A
/// measurement dated even one second after `now` is `ObservedInTheFuture` (→ `Quarantine`): the
/// caller takes `now` once per evaluation, never once per batch before the measurements.
///
/// The config is a [`ValidConfig`]: it already passed [`FilterConfig::validate`], so a filter
/// cannot be silently meaningless here.
pub fn evaluate(obs: &TokenObservation, cfg: &ValidConfig, now: u64) -> FilterReport {
    let cfg: &FilterConfig = cfg; // deref: the checks only read plain thresholds
    // `iter()` walks the list, `flat_map` runs each check and chains the `Vec`s it returns
    // into one stream, `collect` gathers that stream into a single `Vec<Reason>`.
    let reasons: Vec<Reason> = CHECKS
        .iter()
        .flat_map(|check| check(obs, cfg, now))
        .collect();

    // `Status` is ordered best → worst, so `max` is "the worst reason". An empty list has no
    // max (`None`): `unwrap_or` turns that into the best status.
    let status = reasons
        .iter()
        .map(Reason::status)
        .max()
        .unwrap_or(Status::EligiblePaper);

    FilterReport { status, reasons }
}

// ---------------------------------------------------------------------------------------------
// Criteria
// ---------------------------------------------------------------------------------------------

fn check_age(obs: &TokenObservation, cfg: &FilterConfig, now: u64) -> Vec<Reason> {
    let Some(created_at) = obs.created_at else {
        return vec![Reason::Missing {
            criterion: Criterion::Age,
        }];
    };
    // `checked_sub` is `None` when the token is "created in the future": bad data.
    let Some(age_secs) = now.checked_sub(created_at) else {
        return vec![Reason::ObservedInTheFuture {
            criterion: Criterion::Age,
        }];
    };
    judge_min(
        Criterion::Age,
        age_secs,
        cfg.min_age_secs,
        cfg.borderline_margin_bps,
    )
    .into_iter()
    .collect()
}

/// Depth and slippage both read the same curve measurement, so freshness is checked once.
/// The curve is priced **first**: if its numbers are unusable, nothing else is judged on them.
fn check_curve(obs: &TokenObservation, cfg: &FilterConfig, now: u64) -> Vec<Reason> {
    let curve = match fresh(obs.curve.as_ref(), Criterion::Curve, cfg, now) {
        Ok(curve) => curve,
        Err(reason) => return vec![reason],
    };
    if curve.complete {
        return vec![Reason::CurveComplete];
    }

    let slippage = curve.buy_slippage_bps(cfg.slippage_probe_lamports, cfg.fees);
    // Only "the curve cannot sell that much" is a verdict about the token. Any other error means
    // the reserves themselves are unusable: unreliable data, not a bad token.
    if let Err(error) = slippage
        && error != CoreError::ExceedsRealReserves
    {
        return vec![Reason::CurveUnreadable { error }];
    }

    let margin = cfg.borderline_margin_bps;
    let mut reasons: Vec<Reason> = judge_min(
        Criterion::CurveDepth,
        curve.real_sol_reserves,
        cfg.min_real_sol_lamports,
        margin,
    )
    .into_iter()
    .collect();
    match slippage {
        Ok(bps) => reasons.extend(judge_max(
            Criterion::Slippage,
            bps,
            cfg.max_slippage_bps,
            margin,
        )),
        // Almost sold out: the simulated buy is impossible → eliminatory.
        Err(_) => reasons.push(Reason::BuyNotPossible),
    }
    reasons
}

fn check_buyers(obs: &TokenObservation, cfg: &FilterConfig, now: u64) -> Vec<Reason> {
    match fresh(obs.distinct_buyers_5m.as_ref(), Criterion::Buyers, cfg, now) {
        Err(reason) => vec![reason],
        Ok(&buyers) => judge_min(
            Criterion::Buyers,
            u64::from(buyers),
            u64::from(cfg.min_distinct_buyers_5m),
            cfg.borderline_margin_bps,
        )
        .into_iter()
        .collect(),
    }
}

fn check_creator_share(obs: &TokenObservation, cfg: &FilterConfig, now: u64) -> Vec<Reason> {
    at_most_bps(
        obs.creator_share_bps.as_ref(),
        Criterion::CreatorShare,
        cfg.max_creator_share_bps,
        cfg,
        now,
    )
}

fn check_early_buys(obs: &TokenObservation, cfg: &FilterConfig, now: u64) -> Vec<Reason> {
    at_most_bps(
        obs.early_buy_share_bps.as_ref(),
        Criterion::EarlyBuys,
        cfg.max_early_buy_share_bps,
        cfg,
        now,
    )
}

fn check_top_holders(obs: &TokenObservation, cfg: &FilterConfig, now: u64) -> Vec<Reason> {
    at_most_bps(
        obs.top10_share_bps.as_ref(),
        Criterion::TopHolders,
        cfg.max_top10_share_bps,
        cfg,
        now,
    )
}

fn check_creator_sells(obs: &TokenObservation, cfg: &FilterConfig, now: u64) -> Vec<Reason> {
    at_most_bps(
        obs.creator_sold_bps.as_ref(),
        Criterion::CreatorSells,
        cfg.max_creator_sold_bps,
        cfg,
        now,
    )
}

/// An active authority is not proof of fraud, but the conservative default is `Quarantine`.
fn check_authorities(obs: &TokenObservation, cfg: &FilterConfig, now: u64) -> Vec<Reason> {
    match fresh(obs.authorities.as_ref(), Criterion::Authorities, cfg, now) {
        Err(reason) => vec![reason],
        Ok(a) if a.mint_active || a.freeze_active => vec![Reason::ActiveAuthority {
            mint: a.mint_active,
            freeze: a.freeze_active,
        }],
        Ok(_) => Vec::new(),
    }
}

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

/// The value of a measurement if it exists and is fresh enough, else the reason why not.
/// `Result<&T, Reason>` lets each criterion use `match` on "usable value or explained problem".
fn fresh<'a, T>(
    measure: Option<&'a Measured<T>>,
    criterion: Criterion,
    cfg: &FilterConfig,
    now: u64,
) -> Result<&'a T, Reason> {
    // `ok_or` turns `Option` into `Result`; `?` returns the `Err` straight away.
    let measured = measure.ok_or(Reason::Missing { criterion })?;
    measured
        .fresh_at(now, cfg.max_data_age_secs)
        .map_err(|unfresh| match unfresh {
            FreshnessError::InTheFuture => Reason::ObservedInTheFuture { criterion },
            FreshnessError::Stale { age_secs } => Reason::Stale {
                criterion,
                age_secs,
                max_age_secs: cfg.max_data_age_secs,
            },
        })
}

/// "At most" criterion on a share in bps. A share above 100 % is impossible: corrupt data.
fn at_most_bps(
    measure: Option<&Measured<Bps>>,
    criterion: Criterion,
    max: Bps,
    cfg: &FilterConfig,
    now: u64,
) -> Vec<Reason> {
    match fresh(measure, criterion, cfg, now) {
        Err(reason) => vec![reason],
        Ok(&value) if value > FULL_BPS => vec![Reason::OutOfRange {
            criterion,
            value: u64::from(value),
        }],
        Ok(&value) => judge_max(
            criterion,
            u64::from(value),
            u64::from(max),
            cfg.borderline_margin_bps,
        )
        .into_iter()
        .collect(),
    }
}

/// `value` must be ≤ `max`. Over → `AboveMaximum`; within the margin below → `NearThreshold`.
///
/// The margin rule: with `max = 1 000` and a 10 % margin, the "comfortable" zone is `≤ 900`.
/// `u128` holds `u64 × bps` without overflow (2^64 × 2^32 < 2^128), so plain `*` is safe here.
fn judge_max(criterion: Criterion, value: u64, max: u64, margin_bps: Bps) -> Option<Reason> {
    if value > max {
        return Some(Reason::AboveMaximum {
            criterion,
            value,
            max,
        });
    }
    let full = u128::from(FULL_BPS);
    let comfortable = u128::from(max) * full.saturating_sub(u128::from(margin_bps)) / full;
    (u128::from(value) > comfortable).then_some(Reason::NearThreshold {
        criterion,
        value,
        limit: max,
    })
}

/// `value` must be ≥ `min`. Under → `BelowMinimum`; within the margin above → `NearThreshold`.
/// The comfortable zone starts at `ceil(min × (1 + margin))`.
fn judge_min(criterion: Criterion, value: u64, min: u64, margin_bps: Bps) -> Option<Reason> {
    if value < min {
        return Some(Reason::BelowMinimum {
            criterion,
            value,
            min,
        });
    }
    let full = u128::from(FULL_BPS);
    let comfortable = (u128::from(min) * (full + u128::from(margin_bps))).div_ceil(full);
    (u128::from(value) < comfortable).then_some(Reason::NearThreshold {
        criterion,
        value,
        limit: min,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use proptest::prelude::*;

    proptest! {
        // `judge_*` are private, so their exact rule is checked here against a division-free
        // oracle: `value × 10 000` compared with `limit × (10 000 ± margin)`, no rounding at all.

        #[test]
        fn prop_judge_max_matches_the_exact_rule(v in any::<u64>(), max in any::<u64>(), m in 0_u32..10_000) {
            let verdict = judge_max(Criterion::Age, v, max, m);
            let above = matches!(verdict, Some(Reason::AboveMaximum { .. }));
            let near = matches!(verdict, Some(Reason::NearThreshold { .. }));
            prop_assert_eq!(above, v > max);
            let exact_near = v <= max
                && u128::from(v) * 10_000 > u128::from(max) * u128::from(10_000 - m);
            prop_assert_eq!(near, exact_near);
        }

        #[test]
        fn prop_judge_min_matches_the_exact_rule(v in any::<u64>(), min in any::<u64>(), m in 0_u32..10_000) {
            let verdict = judge_min(Criterion::Age, v, min, m);
            let below = matches!(verdict, Some(Reason::BelowMinimum { .. }));
            let near = matches!(verdict, Some(Reason::NearThreshold { .. }));
            prop_assert_eq!(below, v < min);
            let exact_near = v >= min
                && u128::from(v) * 10_000 < u128::from(min) * u128::from(10_000 + m);
            prop_assert_eq!(near, exact_near);
        }

        /// Even with a margin far outside the valid range, nothing panics.
        #[test]
        fn prop_judge_never_panics(v in any::<u64>(), limit in any::<u64>(), m in any::<u32>()) {
            let _ = judge_max(Criterion::Age, v, limit, m);
            let _ = judge_min(Criterion::Age, v, limit, m);
        }
    }
}
