//! The computation: grade each factor, add the pillars, cap on a critical risk, say what is missing.

use super::config::{Ramp, ScoreConfig, ValidScoreConfig};
use super::report::{
    Absence, Confidence, ConfidenceLevel, Factor, FactorScore, MissingData, NotScored, Outcome,
    Pillar, Positive, Risk, RiskLevel, Score, ScoreReport, SubScore, SubScores,
};
use crate::curve::CurveState;
use crate::filters::{Bps, FULL_BPS, FilterReport, Measured, Reason, Status, TokenObservation};

/// What grading one factor produces: the raw value and its grade, or why it is absent.
type GradeResult = Result<(u64, Bps), Absence>;

/// Scores a token at instant `now` (Unix seconds), given the verdict of the filters.
///
/// - **Only `EligiblePaper` and `Watched` are scored.** `Quarantine` and `Rejected` return
///   [`NotScored`] with the reasons that blocked them: a score on a rejected token would invite
///   reading it as "almost eligible".
/// - **Missing data earns 0 and is listed**, never replaced by a default; the confidence drops.
/// - **A critical risk caps the total** at `critical_cap_points`: the pillars are added first, then
///   `min(total, cap)`. A token cannot buy back an active authority or fake volume with a deep curve.
/// - **Deterministic and integer-only**: same inputs, same report, no `f64`, no clock read.
///
/// `filter` must be the verdict of `evaluate(obs, ..)` computed on this very `obs` and this `now`:
/// the score does not re-check it (it only re-reads the authorities and the round trips, for the
/// critical cap).
pub fn score(
    obs: &TokenObservation,
    filter: &FilterReport,
    cfg: &ValidScoreConfig,
    now: u64,
) -> ScoreReport {
    if !matches!(filter.status, Status::EligiblePaper | Status::Watched) {
        return ScoreReport::NotScored(NotScored {
            status: filter.status,
            // The reasons that carry the blocking status, not the milder ones around them.
            reasons: filter
                .reasons
                .iter()
                .filter(|reason| reason.status() == filter.status)
                .copied()
                .collect(),
            now,
        });
    }
    let cfg: &ScoreConfig = cfg; // deref: the grading only reads plain numbers

    let factors: Vec<FactorScore> = Factor::ALL
        .iter()
        .map(|&factor| FactorScore {
            factor,
            outcome: grade_factor(factor, obs, cfg, now),
        })
        .collect();
    let sub_scores = SubScores {
        security: sub_score(Pillar::Security, &factors, cfg),
        exit: sub_score(Pillar::Exit, &factors, cfg),
        activity: sub_score(Pillar::Activity, &factors, cfg),
        distribution: sub_score(Pillar::Distribution, &factors, cfg),
    };

    let uncapped_total: u32 = sub_scores.total();
    let risks = risks_of(obs, filter, cfg, now);
    let capped_at = risks
        .iter()
        .any(|risk| risk.level() == RiskLevel::Critical)
        .then_some(cfg.critical_cap_points);
    // `map_or(default, f)`: no cap → the plain total; a cap → the smaller of the two.
    let total = capped_at.map_or(uncapped_total, |cap| uncapped_total.min(cap));

    ScoreReport::Scored(Score {
        total,
        uncapped_total,
        capped_at,
        sub_scores,
        positives: positives_of(&factors, cfg),
        missing: missing_of(&factors),
        confidence: confidence_of(&factors, cfg),
        factors,
        risks,
        status: filter.status,
        now,
    })
}

// ---------------------------------------------------------------------------------------------
// Factors
// ---------------------------------------------------------------------------------------------

fn grade_factor(factor: Factor, obs: &TokenObservation, cfg: &ScoreConfig, now: u64) -> Outcome {
    let graded: GradeResult = match factor {
        Factor::CreatorShare => {
            share_grade(obs.creator_share_bps.as_ref(), cfg.creator_share, cfg, now)
        }
        Factor::EarlyBuys => share_grade(
            obs.early_buy_share_bps.as_ref(),
            cfg.early_buy_share,
            cfg,
            now,
        ),
        Factor::CreatorSells => {
            share_grade(obs.creator_sold_bps.as_ref(), cfg.creator_sold, cfg, now)
        }
        Factor::RoundTrips => share_grade(
            obs.round_trip_share_bps.as_ref(),
            cfg.round_trip_share,
            cfg,
            now,
        ),
        Factor::TopHolders => share_grade(obs.top10_share_bps.as_ref(), cfg.top10_share, cfg, now),
        Factor::Authorities => usable(obs.authorities.as_ref(), cfg, now).map(|a| {
            let active = u64::from(a.mint_active) + u64::from(a.freeze_active);
            // Binary: revoked is the only good answer, one active authority is already the worst.
            (active, if active == 0 { FULL_BPS } else { 0 })
        }),
        Factor::CurveDepth => usable_curve(obs, cfg, now).map(|curve| {
            let depth = curve.real_sol_reserves;
            (depth, cfg.curve_depth_lamports.grade(depth))
        }),
        Factor::Slippage => slippage_grade(obs, cfg, now),
        Factor::Volume => usable(obs.volume_5m_lamports.as_ref(), cfg, now)
            .map(|&volume| (volume, cfg.volume_5m_lamports.grade(volume))),
        Factor::BuyPressure => buy_pressure_grade(obs, cfg, now),
        Factor::AverageTrade => average_trade_grade(obs, cfg, now),
        Factor::DistinctBuyers => usable(obs.distinct_buyers_5m.as_ref(), cfg, now).map(|&n| {
            let buyers = u64::from(n);
            (buyers, cfg.distinct_buyers.grade(buyers))
        }),
        Factor::TradesPerBuyer => trades_per_buyer_grade(obs, cfg, now),
    };
    // `match` on the `Result` turns "value or absence" into the public `Outcome`.
    match graded {
        Ok((value, grade_bps)) => Outcome::Graded { value, grade_bps },
        Err(absence) => Outcome::Missing(absence),
    }
}

/// The value of a measurement if it exists and is fresh enough, else why not.
/// (The twin of the filters' `fresh`, with an `Absence` instead of a filter `Reason`.)
fn usable<'a, T>(
    measure: Option<&'a Measured<T>>,
    cfg: &ScoreConfig,
    now: u64,
) -> Result<&'a T, Absence> {
    let measured = measure.ok_or(Absence::NotObserved)?;
    let age_secs = now
        .checked_sub(measured.observed_at)
        .ok_or(Absence::ObservedInTheFuture)?;
    if age_secs > cfg.max_data_age_secs {
        return Err(Absence::Stale { age_secs });
    }
    Ok(&measured.value)
}

/// The curve if it is fresh AND consistent and tradable. Both curve factors go through this gate:
/// a corrupt or completed curve must not earn depth points while its slippage is ungradable.
fn usable_curve<'a>(
    obs: &'a TokenObservation,
    cfg: &ScoreConfig,
    now: u64,
) -> Result<&'a CurveState, Absence> {
    let curve: &CurveState = usable(obs.curve.as_ref(), cfg, now)?;
    curve.check_tradable().map_err(|_| Absence::Unusable)?;
    Ok(curve)
}

/// A share in bps graded on `ramp`. Above 100 % is corrupt data, not a measurement.
fn share_grade(
    measure: Option<&Measured<Bps>>,
    ramp: Ramp,
    cfg: &ScoreConfig,
    now: u64,
) -> GradeResult {
    let &share = usable(measure, cfg, now)?;
    if share > FULL_BPS {
        return Err(Absence::Unusable);
    }
    let value = u64::from(share);
    Ok((value, ramp.grade(value)))
}

/// Slippage of the simulated buy on the measured curve. An unpriceable curve cannot be graded
/// (the filters would have refused it, so this only guards an inconsistent call).
fn slippage_grade(obs: &TokenObservation, cfg: &ScoreConfig, now: u64) -> GradeResult {
    let curve = usable_curve(obs, cfg, now)?;
    let bps: u64 = curve
        .buy_slippage_bps(cfg.slippage_probe_lamports, cfg.fees)
        .map_err(|_| Absence::Unusable)?;
    Ok((bps, cfg.slippage_bps.grade(bps)))
}

/// Buyers as a share of buyers + sellers, in bps. Needs both counts.
fn buy_pressure_grade(obs: &TokenObservation, cfg: &ScoreConfig, now: u64) -> GradeResult {
    let buyers = u64::from(*usable(obs.distinct_buyers_5m.as_ref(), cfg, now)?);
    let sellers = u64::from(*usable(obs.distinct_sellers_5m.as_ref(), cfg, now)?);
    // `buyers × 10 000` fits in `u64` (a `u32` count), and `checked_div` refuses 0 / 0.
    let share = (buyers * u64::from(FULL_BPS))
        .checked_div(buyers + sellers)
        .ok_or(Absence::Unusable)?;
    Ok((share, cfg.buy_pressure_bps.grade(share)))
}

/// Volume per trade, in lamports. Needs the volume and a non-zero trade count.
fn average_trade_grade(obs: &TokenObservation, cfg: &ScoreConfig, now: u64) -> GradeResult {
    let volume = *usable(obs.volume_5m_lamports.as_ref(), cfg, now)?;
    let trades = u64::from(*usable(obs.trades_5m.as_ref(), cfg, now)?);
    let average = volume.checked_div(trades).ok_or(Absence::Unusable)?;
    Ok((average, cfg.average_trade_lamports.grade(average)))
}

/// Trades per distinct buyer, times 100. Needs the trades and a non-zero buyer count.
fn trades_per_buyer_grade(obs: &TokenObservation, cfg: &ScoreConfig, now: u64) -> GradeResult {
    let trades = u64::from(*usable(obs.trades_5m.as_ref(), cfg, now)?);
    let buyers = u64::from(*usable(obs.distinct_buyers_5m.as_ref(), cfg, now)?);
    // `buyers == 0` is refused first; `div_ceil` rounds the unfavourable (lower-is-better) side up.
    if buyers == 0 {
        return Err(Absence::Unusable);
    }
    let ratio = (trades * 100).div_ceil(buyers);
    Ok((ratio, cfg.trades_per_buyer_x100.grade(ratio)))
}

// ---------------------------------------------------------------------------------------------
// Pillars, risks, report parts
// ---------------------------------------------------------------------------------------------

/// A pillar is the plain average of its factors' grades (a missing factor counts 0), turned into
/// points of its weight. Equal factor weights are a hypothesis, not a measured result.
/// Points = `floor(weight × Σ grades / (count × 10 000))`, a single floor (flooring the average
/// first would lose points). It never decreases when a grade grows, and a perfect pillar earns
/// exactly its weight.
pub(super) fn sub_score(pillar: Pillar, factors: &[FactorScore], cfg: &ScoreConfig) -> SubScore {
    let (count, sum) = factors
        .iter()
        .filter(|f| f.factor.pillar() == pillar)
        .fold((0_u64, 0_u64), |(count, sum), f| {
            (count + 1, sum + u64::from(f.grade_bps()))
        });
    let max: u32 = cfg.weights.of(pillar);
    // One single floor: weight × Σgrades / (count × 10 000). count ≤ 13 and Σ ≤ 130 000: no
    // overflow; `checked_div` covers a pillar with no factor.
    let points = (u64::from(max) * sum)
        .checked_div(count * u64::from(FULL_BPS))
        .unwrap_or(0);
    SubScore {
        points: u32::try_from(points).unwrap_or(max),
        max,
    }
}

/// The risks of this token: critical ones first, then the filters' near-limit warnings.
fn risks_of(
    obs: &TokenObservation,
    filter: &FilterReport,
    cfg: &ScoreConfig,
    now: u64,
) -> Vec<Risk> {
    let mut risks: Vec<Risk> = Vec::new();
    if let Ok(authorities) = usable(obs.authorities.as_ref(), cfg, now)
        && (authorities.mint_active || authorities.freeze_active)
    {
        risks.push(Risk::ActiveAuthority {
            mint: authorities.mint_active,
            freeze: authorities.freeze_active,
        });
    }
    // A share above 100 % is corrupt (the factor is missing), not a critical measurement.
    if let Ok(&share) = usable(obs.round_trip_share_bps.as_ref(), cfg, now)
        && (cfg.critical_round_trip_bps..=FULL_BPS).contains(&share)
    {
        risks.push(Risk::ArtificialVolume {
            round_trip_share_bps: share,
            critical_from_bps: cfg.critical_round_trip_bps,
        });
    }
    for reason in &filter.reasons {
        if let &Reason::NearThreshold {
            criterion,
            value,
            limit,
        } = reason
        {
            risks.push(Risk::NearFilterLimit {
                criterion,
                value,
                limit,
            });
        }
    }
    risks
}

fn positives_of(factors: &[FactorScore], cfg: &ScoreConfig) -> Vec<Positive> {
    factors
        .iter()
        .filter_map(|f| match f.outcome {
            Outcome::Graded { value, grade_bps } if grade_bps >= cfg.positive_min_bps => {
                Some(Positive {
                    factor: f.factor,
                    value,
                    grade_bps,
                })
            }
            _ => None,
        })
        .collect()
}

fn missing_of(factors: &[FactorScore]) -> Vec<MissingData> {
    factors
        .iter()
        .filter_map(|f| match f.outcome {
            Outcome::Missing(absence) => Some(MissingData {
                factor: f.factor,
                absence,
            }),
            Outcome::Graded { .. } => None,
        })
        .collect()
}

/// Coverage = the weighted share of factors that were graded; each pillar counts for its weight,
/// so missing the activity data (30 points) weighs more than missing the exit data (15).
fn confidence_of(factors: &[FactorScore], cfg: &ScoreConfig) -> Confidence {
    let weighted: u64 = Pillar::ALL
        .iter()
        .map(|&pillar| {
            let own = factors.iter().filter(|f| f.factor.pillar() == pillar);
            let count = own.clone().count() as u64;
            let graded = own
                .filter(|f| matches!(f.outcome, Outcome::Graded { .. }))
                .count() as u64;
            (u64::from(cfg.weights.of(pillar)) * graded * u64::from(FULL_BPS))
                .checked_div(count)
                .unwrap_or(0)
        })
        .sum();
    let coverage_bps: Bps = weighted
        .checked_div(cfg.weights.total())
        .and_then(|bps| Bps::try_from(bps).ok())
        .unwrap_or(0);
    // A critical-risk signal that could not be measured is the one gap that can hide the worst
    // news, so it holds the confidence at Medium at most, whatever the overall coverage.
    let critical_signals_known = [Factor::Authorities, Factor::RoundTrips]
        .iter()
        .all(|critical| {
            factors
                .iter()
                .any(|f| f.factor == *critical && matches!(f.outcome, Outcome::Graded { .. }))
        });
    let level = if coverage_bps >= cfg.high_confidence_min_coverage_bps && critical_signals_known {
        ConfidenceLevel::High
    } else if coverage_bps >= cfg.medium_confidence_min_coverage_bps {
        ConfidenceLevel::Medium
    } else {
        ConfidenceLevel::Low
    };
    Confidence {
        level,
        coverage_bps,
    }
}
