//! Tests of the score: config, scales, the spec § 16 fixtures, missing data, then property tests.

use proptest::prelude::*;

use super::*;
use crate::curve::{CurveState, FeeBps, LAMPORTS_PER_SOL};
use crate::filters::{
    Authorities, ConfigError, Criterion, FilterConfig, FilterReport, Measured, Reason, Status,
    TokenObservation, ValidConfig, evaluate,
};

/// A fixed "now" so every test is reproducible.
const NOW: u64 = 1_800_000_000;
const SOL: u64 = LAMPORTS_PER_SOL;

fn cfg() -> ScoreConfig {
    ScoreConfig::default()
}

fn valid() -> ValidScoreConfig {
    ValidScoreConfig::default()
}

fn measured<T>(value: T, secs_ago: u64) -> Option<Measured<T>> {
    Some(Measured {
        value,
        observed_at: NOW - secs_ago,
    })
}

/// A curve that took `sol` lamports of buys at 100 + 50 bps fees.
fn curve_with(sol: u64) -> CurveState {
    let fees: FeeBps = FeeBps::new(100, 50).unwrap();
    CurveState::INITIAL.buy(sol, fees).unwrap().1
}

const NO_AUTHORITY: Authorities = Authorities {
    mint_active: false,
    freeze_active: false,
};

/// A good token, nothing exceptional: passes every filter comfortably, every measure present.
fn good() -> TokenObservation {
    TokenObservation {
        created_at: Some(NOW - 300),
        curve: measured(curve_with(12 * SOL), 5),
        distinct_buyers_5m: measured(40, 5),
        creator_share_bps: measured(300, 5),
        early_buy_share_bps: measured(500, 5),
        top10_share_bps: measured(2_500, 5),
        creator_sold_bps: measured(0, 5),
        authorities: measured(NO_AUTHORITY, 5),
        volume_5m_lamports: measured(9 * SOL, 5),
        trades_5m: measured(120, 5),
        distinct_sellers_5m: measured(25, 5),
        round_trip_share_bps: measured(500, 5),
    }
}

/// A token at the best end of every scale: the score must reach exactly 100.
fn perfect() -> TokenObservation {
    TokenObservation {
        created_at: Some(NOW - 3_600),
        curve: measured(curve_with(40 * SOL), 5),
        distinct_buyers_5m: measured(100, 5),
        creator_share_bps: measured(0, 5),
        early_buy_share_bps: measured(0, 5),
        top10_share_bps: measured(1_500, 5),
        creator_sold_bps: measured(0, 5),
        authorities: measured(NO_AUTHORITY, 5),
        volume_5m_lamports: measured(20 * SOL, 5),
        trades_5m: measured(100, 5),
        distinct_sellers_5m: measured(20, 5),
        round_trip_share_bps: measured(0, 5),
    }
}

/// The real chain: filters first, then the score on their verdict.
fn run(obs: &TokenObservation) -> ScoreReport {
    let filter: FilterReport = evaluate(obs, &ValidConfig::default(), NOW);
    score(obs, &filter, &valid(), NOW)
}

/// The score alone, with the filters out of the picture (an "everything passes" verdict).
fn run_passing(obs: &TokenObservation) -> ScoreReport {
    score(obs, &passing(), &valid(), NOW)
}

fn passing() -> FilterReport {
    FilterReport {
        status: Status::EligiblePaper,
        reasons: Vec::new(),
    }
}

fn scored(report: ScoreReport) -> Score {
    match report {
        ScoreReport::Scored(s) => s,
        ScoreReport::NotScored(n) => panic!("expected a score, got {n:?}"),
    }
}

fn not_scored(report: ScoreReport) -> NotScored {
    match report {
        ScoreReport::NotScored(n) => n,
        ScoreReport::Scored(s) => panic!("expected NotScored, got a score of {}", s.total),
    }
}

fn factor_of(score: &Score, factor: Factor) -> FactorScore {
    *score
        .factors
        .iter()
        .find(|f| f.factor == factor)
        .expect("every factor is in the report")
}

// ---------------------------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------------------------

#[test]
fn default_score_config_is_valid_and_matches_the_spec() {
    let c = cfg();
    assert_eq!(c.validate(), Ok(valid()));
    // Spec § 8: security 35, exit 15, activity 30, distribution 20 (viral 0 = no pillar).
    assert_eq!(c.weights.security, 35);
    assert_eq!(c.weights.exit, 15);
    assert_eq!(c.weights.activity, 30);
    assert_eq!(c.weights.distribution, 20);
    assert_eq!(c.weights.total(), 100);
}

#[test]
fn default_scales_start_where_the_filters_stop() {
    // A scale that starts at a filter limit must follow that limit, never a second copy of it.
    let c = cfg();
    let f = FilterConfig::default();
    assert_eq!(c.creator_share.worst, u64::from(f.max_creator_share_bps));
    assert_eq!(
        c.early_buy_share.worst,
        u64::from(f.max_early_buy_share_bps)
    );
    assert_eq!(c.creator_sold.worst, u64::from(f.max_creator_sold_bps));
    assert_eq!(c.top10_share.worst, u64::from(f.max_top10_share_bps));
    assert_eq!(c.curve_depth_lamports.worst, f.min_real_sol_lamports);
    assert_eq!(c.slippage_bps.worst, f.max_slippage_bps);
    assert_eq!(c.distinct_buyers.worst, u64::from(f.min_distinct_buyers_5m));
    assert_eq!(c.slippage_probe_lamports, f.slippage_probe_lamports);
    assert_eq!(c.fees, f.fees);
    assert_eq!(c.max_data_age_secs, f.max_data_age_secs);
}

#[test]
fn a_score_config_follows_the_filter_config_it_is_built_from() {
    // Filters run with a 5-minute freshness: the score built from the same FilterConfig must agree,
    // or data the filters accepted would silently become "stale" and earn nothing.
    let filters = FilterConfig {
        max_data_age_secs: 300,
        min_real_sol_lamports: 7 * SOL,
        ..FilterConfig::default()
    };
    let score_cfg: ValidScoreConfig =
        ScoreConfig::for_filters(&filters.validate().expect("a valid filter config"))
            .expect("derived from a valid filter config");
    assert_eq!(score_cfg.max_data_age_secs, 300);
    assert_eq!(score_cfg.curve_depth_lamports.worst, 7 * SOL);
    assert_eq!(
        ScoreConfig::default(),
        *ScoreConfig::for_filters(&ValidConfig::default()).expect("the defaults are valid")
    );

    let old_but_fresh_for_the_filters = TokenObservation {
        volume_5m_lamports: measured(9 * SOL, 200),
        ..good()
    };
    let s = scored(score(
        &old_but_fresh_for_the_filters,
        &passing(),
        &score_cfg,
        NOW,
    ));
    assert!(matches!(
        factor_of(&s, Factor::Volume).outcome,
        Outcome::Graded { .. }
    ));
    // With the default 60 s config the same measure is stale: this is the drift being prevented.
    let s = scored(run_passing(&old_but_fresh_for_the_filters));
    assert!(matches!(
        factor_of(&s, Factor::Volume).outcome,
        Outcome::Missing(Absence::Stale { .. })
    ));
}

#[test]
fn a_strict_filter_limit_shortens_its_scale_instead_of_being_refused() {
    // A filter limit at or past the usual best end of a scale used to leave a flat or inverted
    // scale, hence an `Err` for a filter config `evaluate` accepts. The scale now shrinks to one
    // step past the limit: a token that passes the filter earns the full grade.
    type RampOf = fn(&ScoreConfig) -> Ramp;
    let cases: [(FilterConfig, RampOf, Ramp); 7] = [
        (
            FilterConfig {
                max_creator_share_bps: 0, // only 0 passes: 0 earns everything
                ..FilterConfig::default()
            },
            |c| c.creator_share,
            Ramp::new(1, 0),
        ),
        (
            FilterConfig {
                max_early_buy_share_bps: 0,
                ..FilterConfig::default()
            },
            |c| c.early_buy_share,
            Ramp::new(1, 0),
        ),
        (
            FilterConfig {
                max_creator_sold_bps: 0,
                ..FilterConfig::default()
            },
            |c| c.creator_sold,
            Ramp::new(1, 0),
        ),
        (
            FilterConfig {
                max_top10_share_bps: 1_000, // below the usual best end (1 500)
                ..FilterConfig::default()
            },
            |c| c.top10_share,
            Ramp::new(1_000, 999),
        ),
        (
            FilterConfig {
                max_slippage_bps: 200, // above the fees (150), below the usual best end (250)
                ..FilterConfig::default()
            },
            |c| c.slippage_bps,
            Ramp::new(200, 199),
        ),
        (
            FilterConfig {
                min_real_sol_lamports: 40 * SOL, // past the usual best end (30 SOL)
                ..FilterConfig::default()
            },
            |c| c.curve_depth_lamports,
            Ramp::new(40 * SOL, 40 * SOL + 1),
        ),
        (
            FilterConfig {
                min_distinct_buyers_5m: 100, // past the usual best end (80)
                ..FilterConfig::default()
            },
            |c| c.distinct_buyers,
            Ramp::new(100, 101),
        ),
    ];
    for (filters, ramp_of, expected) in cases {
        let cfg: ValidScoreConfig =
            ScoreConfig::for_filters(&filters.validate().expect("the filters accept it"))
                .expect("every valid filter config gives a valid score config");
        assert_eq!(ramp_of(&cfg), expected);
    }
}

#[test]
fn the_slippage_scale_follows_the_fees() {
    // The slippage is measured fees included: its best end is the fees + 100 bps of impact.
    let filters = FilterConfig {
        fees: FeeBps::new(300, 50).unwrap(),
        max_slippage_bps: 1_000,
        ..FilterConfig::default()
    };
    let cfg: ValidScoreConfig =
        ScoreConfig::for_filters(&filters.validate().expect("the filters accept it"))
            .expect("valid");
    assert_eq!(cfg.slippage_bps, Ramp::new(1_000, 450));
    // The defaults (150 bps of fees) keep the documented 250 bps.
    assert_eq!(ScoreConfig::default().slippage_bps.best, 250);
}

#[test]
fn a_round_trip_scale_that_still_grades_a_critical_share_is_refused() {
    // A share from `critical_round_trip_bps` is a critical risk: it must earn nothing on its
    // scale. Lowering the critical threshold without the scale's worst end would leave shares
    // between the two both "critical" and graded above 0.
    let err: ConfigError = ScoreConfig {
        critical_round_trip_bps: 2_000, // the default scale still grades up to 3 000
        ..ScoreConfig::default()
    }
    .validate()
    .expect_err("a critical share must not earn points");
    assert_eq!(err.field, "round_trip_share");

    // A scale that reaches 0 before the critical threshold is fine: stricter, never contradictory.
    ScoreConfig {
        critical_round_trip_bps: 4_000,
        ..ScoreConfig::default()
    }
    .validate()
    .expect("a scale ending below the critical share is valid");
}

#[test]
fn a_pillar_is_floored_once_not_twice() {
    // Activity: weight 30 over 3 factors. One factor at 1 000 bps and two at 0 is exactly
    // 30 × 1 000 / (3 × 10 000) = 1 point; flooring the average first (333 bps) would lose it.
    let graded = |factor: Factor, grade_bps: u32| FactorScore {
        factor,
        outcome: Outcome::Graded {
            value: 0,
            grade_bps,
        },
    };
    let activity = |volume_bps: u32| {
        [
            graded(Factor::Volume, volume_bps),
            graded(Factor::BuyPressure, 0),
            graded(Factor::AverageTrade, 0),
        ]
    };
    for (volume_bps, expected) in [(1_000, 1), (2_000, 2), (999, 0), (10_000, 10)] {
        let sub: SubScore = compute::sub_score(Pillar::Activity, &activity(volume_bps), &cfg());
        assert_eq!(sub.points, expected, "volume grade {volume_bps} bps");
        assert_eq!(sub.max, 30);
    }
}

#[test]
fn a_zero_critical_round_trip_threshold_is_refused() {
    let c = ScoreConfig {
        critical_round_trip_bps: 0,
        ..cfg()
    };
    assert_eq!(c.validate().unwrap_err().field, "critical_round_trip_bps");
}

#[test]
fn weights_must_sum_to_100() {
    let with = |security, exit, activity, distribution| ScoreConfig {
        weights: ScoreWeights {
            security,
            exit,
            activity,
            distribution,
        },
        ..cfg()
    };
    assert!(with(35, 15, 30, 20).validate().is_ok());
    for bad in [with(35, 15, 30, 19), with(35, 15, 30, 21), with(0, 0, 0, 0)] {
        assert_eq!(bad.validate().unwrap_err().field, "weights");
    }
    // Four huge weights must be refused, not overflow.
    let huge = with(u32::MAX, u32::MAX, u32::MAX, u32::MAX);
    assert_eq!(huge.validate().unwrap_err().field, "weights");
}

#[test]
fn a_pillar_can_be_switched_off_with_weight_zero() {
    let off = ScoreConfig {
        weights: ScoreWeights {
            security: 50,
            exit: 20,
            activity: 30,
            distribution: 0,
        },
        ..cfg()
    };
    let config: ValidScoreConfig = off.validate().expect("a zero weight is allowed");
    let s = scored(score(&perfect(), &passing(), &config, NOW));
    assert_eq!(s.sub_scores.distribution, SubScore { points: 0, max: 0 });
    assert_eq!(s.total, 100, "the other pillars still add up to 100");
}

#[test]
fn the_critical_cap_must_stay_below_the_maximum() {
    for cap in [100, 101, u32::MAX] {
        let c = ScoreConfig {
            critical_cap_points: cap,
            ..cfg()
        };
        assert_eq!(c.validate().unwrap_err().field, "critical_cap_points");
    }
    let c = ScoreConfig {
        critical_cap_points: 99,
        ..cfg()
    };
    assert!(c.validate().is_ok());
}

#[test]
fn every_scale_needs_two_different_ends() {
    let flat = Ramp::new(5, 5);
    let cases = [
        (
            "creator_share",
            ScoreConfig {
                creator_share: flat,
                ..cfg()
            },
        ),
        (
            "early_buy_share",
            ScoreConfig {
                early_buy_share: flat,
                ..cfg()
            },
        ),
        (
            "creator_sold",
            ScoreConfig {
                creator_sold: flat,
                ..cfg()
            },
        ),
        (
            "round_trip_share",
            ScoreConfig {
                round_trip_share: flat,
                ..cfg()
            },
        ),
        (
            "curve_depth_lamports",
            ScoreConfig {
                curve_depth_lamports: flat,
                ..cfg()
            },
        ),
        (
            "slippage_bps",
            ScoreConfig {
                slippage_bps: flat,
                ..cfg()
            },
        ),
        (
            "volume_5m_lamports",
            ScoreConfig {
                volume_5m_lamports: flat,
                ..cfg()
            },
        ),
        (
            "buy_pressure_bps",
            ScoreConfig {
                buy_pressure_bps: flat,
                ..cfg()
            },
        ),
        (
            "average_trade_lamports",
            ScoreConfig {
                average_trade_lamports: flat,
                ..cfg()
            },
        ),
        (
            "top10_share",
            ScoreConfig {
                top10_share: flat,
                ..cfg()
            },
        ),
        (
            "distinct_buyers",
            ScoreConfig {
                distinct_buyers: flat,
                ..cfg()
            },
        ),
        (
            "trades_per_buyer_x100",
            ScoreConfig {
                trades_per_buyer_x100: flat,
                ..cfg()
            },
        ),
    ];
    for (field, config) in cases {
        assert_eq!(config.validate().unwrap_err().field, field);
    }
}

#[test]
fn a_scale_pointing_the_wrong_way_is_refused() {
    // "Lower is better" factors need best < worst; "higher is better" ones best > worst.
    let lower_inverted = ScoreConfig {
        creator_share: Ramp::new(0, 1_000),
        ..cfg()
    };
    assert_eq!(
        lower_inverted.validate().unwrap_err().field,
        "creator_share"
    );
    let higher_inverted = ScoreConfig {
        volume_5m_lamports: Ramp::new(20 * SOL, 0),
        ..cfg()
    };
    assert_eq!(
        higher_inverted.validate().unwrap_err().field,
        "volume_5m_lamports"
    );
}

#[test]
fn every_factor_is_listed_once() {
    for (i, a) in Factor::ALL.iter().enumerate() {
        assert!(Factor::ALL[i + 1..].iter().all(|b| b != a), "{a:?} twice");
    }
}

#[test]
fn a_scale_on_a_share_cannot_go_past_100_percent() {
    let c = ScoreConfig {
        creator_share: Ramp::new(10_001, 0),
        ..cfg()
    };
    assert_eq!(c.validate().unwrap_err().field, "creator_share");
    let c = ScoreConfig {
        buy_pressure_bps: Ramp::new(3_000, 20_000),
        ..cfg()
    };
    assert_eq!(c.validate().unwrap_err().field, "buy_pressure_bps");
    // A lamport or count scale is not a share: it may go far beyond 10 000.
    let c = ScoreConfig {
        volume_5m_lamports: Ramp::new(0, 1_000 * SOL),
        ..cfg()
    };
    assert!(c.validate().is_ok());
}

#[test]
fn incoherent_thresholds_are_refused() {
    let bad = [
        (
            "positive_min_bps",
            ScoreConfig {
                positive_min_bps: 10_001,
                ..cfg()
            },
        ),
        (
            "critical_round_trip_bps",
            ScoreConfig {
                critical_round_trip_bps: 10_001,
                ..cfg()
            },
        ),
        (
            "high_confidence_min_coverage_bps",
            ScoreConfig {
                high_confidence_min_coverage_bps: 10_001,
                ..cfg()
            },
        ),
        (
            "medium_confidence_min_coverage_bps",
            ScoreConfig {
                medium_confidence_min_coverage_bps: 9_500, // above the high threshold (9 000)
                ..cfg()
            },
        ),
        (
            "max_data_age_secs",
            ScoreConfig {
                max_data_age_secs: 0,
                ..cfg()
            },
        ),
        (
            "slippage_probe_lamports",
            ScoreConfig {
                slippage_probe_lamports: 0,
                ..cfg()
            },
        ),
        (
            "slippage_probe_lamports",
            ScoreConfig {
                slippage_probe_lamports: 1_000 * SOL, // more than the curve sells
                ..cfg()
            },
        ),
    ];
    for (field, config) in bad {
        assert_eq!(config.validate().unwrap_err().field, field);
    }
}

#[test]
fn try_from_validates_like_validate() {
    assert_eq!(ValidScoreConfig::try_from(cfg()), Ok(valid()));
    let bad = ScoreConfig {
        critical_cap_points: 100,
        ..cfg()
    };
    assert!(ValidScoreConfig::try_from(bad).is_err());
}

// ---------------------------------------------------------------------------------------------
// Scales
// ---------------------------------------------------------------------------------------------

#[test]
fn a_ramp_grades_in_both_directions() {
    let higher_is_better = Ramp::new(10, 20);
    assert_eq!(higher_is_better.grade(0), 0, "under worst");
    assert_eq!(higher_is_better.grade(10), 0);
    assert_eq!(higher_is_better.grade(15), 5_000);
    assert_eq!(higher_is_better.grade(20), 10_000);
    assert_eq!(higher_is_better.grade(99), 10_000, "beyond best");

    let lower_is_better = Ramp::new(1_000, 0);
    assert_eq!(lower_is_better.grade(2_000), 0, "beyond worst");
    assert_eq!(lower_is_better.grade(1_000), 0);
    assert_eq!(lower_is_better.grade(250), 7_500);
    assert_eq!(lower_is_better.grade(0), 10_000);
}

#[test]
fn a_ramp_never_panics_even_degenerate_or_huge() {
    assert_eq!(
        Ramp::new(5, 5).grade(7),
        0,
        "invalid config: 0, not a panic"
    );
    let huge = Ramp::new(0, u64::MAX);
    assert_eq!(huge.grade(u64::MAX), 10_000);
    assert_eq!(huge.grade(u64::MAX / 2), 4_999);
    assert_eq!(Ramp::new(u64::MAX, 0).grade(0), 10_000);
}

// ---------------------------------------------------------------------------------------------
// Spec § 16 fixtures
// ---------------------------------------------------------------------------------------------

#[test]
fn healthy_token_is_scored_with_every_part_explained() {
    let s = scored(run(&good()));
    assert_eq!(s.status, Status::EligiblePaper);
    assert_eq!(s.now, NOW);
    assert!(s.risks.is_empty() && s.capped_at.is_none());
    assert!(s.missing.is_empty());
    assert_eq!(s.confidence.level, ConfidenceLevel::High);
    assert_eq!(s.confidence.coverage_bps, 10_000);
    assert_eq!(s.factors.len(), Factor::ALL.len());
    assert_eq!(s.total, s.uncapped_total);
    assert_eq!(s.total, s.sub_scores.total());
    assert!(
        (50..=80).contains(&s.total),
        "a good token is not an exceptional one: {}",
        s.total
    );
}

#[test]
fn healthy_token_grades_match_the_scales_by_hand() {
    let s = scored(run(&good()));
    let grade = |factor| factor_of(&s, factor).outcome;
    // creator 300 on a ramp 1 000 → 0: (1000 − 300) / 1000
    assert_eq!(
        grade(Factor::CreatorShare),
        Outcome::Graded {
            value: 300,
            grade_bps: 7_000
        }
    );
    // early buys 500 on a ramp 2 000 → 0: (2000 − 500) / 2000
    assert_eq!(
        grade(Factor::EarlyBuys),
        Outcome::Graded {
            value: 500,
            grade_bps: 7_500
        }
    );
    // creator sold nothing, authorities revoked: full grade
    assert_eq!(
        grade(Factor::CreatorSells),
        Outcome::Graded {
            value: 0,
            grade_bps: 10_000
        }
    );
    assert_eq!(
        grade(Factor::Authorities),
        Outcome::Graded {
            value: 0,
            grade_bps: 10_000
        }
    );
    // top 10: 2 500 on a ramp 4 000 → 1 500: (4000 − 2500) / 2500
    assert_eq!(
        grade(Factor::TopHolders),
        Outcome::Graded {
            value: 2_500,
            grade_bps: 6_000
        }
    );
    // 40 buyers on a ramp 15 → 80: 25 / 65
    assert_eq!(
        grade(Factor::DistinctBuyers),
        Outcome::Graded {
            value: 40,
            grade_bps: 3_846
        }
    );
    // 40 buyers / (40 + 25) = 61.5 %: beyond the 60 % best
    assert_eq!(
        grade(Factor::BuyPressure),
        Outcome::Graded {
            value: 6_153,
            grade_bps: 10_000
        }
    );
    // 120 trades / 40 buyers = 3.00 each, ramp 800 → 200: (800 − 300) / 600
    assert_eq!(
        grade(Factor::TradesPerBuyer),
        Outcome::Graded {
            value: 300,
            grade_bps: 8_333
        }
    );
    // 9 SOL / 120 trades = 0.075 SOL: (75 − 20) / 180 millisol
    assert_eq!(
        grade(Factor::AverageTrade),
        Outcome::Graded {
            value: 75_000_000,
            grade_bps: 3_055
        }
    );
}

#[test]
fn a_perfect_token_scores_exactly_100_without_any_social_data() {
    // Spec § 16 "social absent": viral has weight 0 and no pillar, so its absence costs nothing.
    let s = scored(run(&perfect()));
    assert_eq!(s.total, 100);
    assert_eq!(
        s.sub_scores.security,
        SubScore {
            points: 35,
            max: 35
        }
    );
    assert_eq!(
        s.sub_scores.exit,
        SubScore {
            points: 15,
            max: 15
        }
    );
    assert_eq!(
        s.sub_scores.activity,
        SubScore {
            points: 30,
            max: 30
        }
    );
    assert_eq!(
        s.sub_scores.distribution,
        SubScore {
            points: 20,
            max: 20
        }
    );
    assert_eq!(
        s.positives.len(),
        Factor::ALL.len(),
        "every factor is a positive"
    );
}

#[test]
fn thinly_filled_curve_is_not_scored() {
    let obs = TokenObservation {
        curve: measured(curve_with(3 * SOL), 5),
        ..good()
    };
    let n = not_scored(run(&obs));
    assert_eq!(n.status, Status::Rejected);
    assert!(n.reasons.iter().any(|r| matches!(
        r,
        Reason::BelowMinimum {
            criterion: Criterion::CurveDepth,
            ..
        }
    )));
}

#[test]
fn concentrated_creator_is_not_scored() {
    let obs = TokenObservation {
        creator_share_bps: measured(2_500, 5),
        ..good()
    };
    let n = not_scored(run(&obs));
    assert_eq!(n.status, Status::Rejected);
    assert!(n.reasons.iter().any(|r| matches!(
        r,
        Reason::AboveMaximum {
            criterion: Criterion::CreatorShare,
            ..
        }
    )));
}

#[test]
fn bundled_launch_is_not_scored() {
    let obs = TokenObservation {
        early_buy_share_bps: measured(3_500, 5),
        ..good()
    };
    let n = not_scored(run(&obs));
    assert_eq!(n.status, Status::Rejected);
    assert!(n.reasons.iter().any(|r| matches!(
        r,
        Reason::AboveMaximum {
            criterion: Criterion::EarlyBuys,
            ..
        }
    )));
}

#[test]
fn token_too_recent_is_not_scored() {
    let obs = TokenObservation {
        created_at: Some(NOW - 20),
        ..good()
    };
    let n = not_scored(run(&obs));
    assert_eq!(n.status, Status::Rejected);
    assert!(n.reasons.iter().any(|r| matches!(
        r,
        Reason::BelowMinimum {
            criterion: Criterion::Age,
            ..
        }
    )));
}

#[test]
fn provider_unavailable_is_not_scored_and_says_what_is_missing() {
    // Nothing measured: the filters quarantine, the score does not invent anything.
    let n = not_scored(run(&TokenObservation::default()));
    assert_eq!(n.status, Status::Quarantine);
    assert!(!n.reasons.is_empty());
    assert!(
        n.reasons
            .iter()
            .all(|r| matches!(r, Reason::Missing { .. }))
    );
}

#[test]
fn a_curve_that_cannot_sell_the_probe_is_not_scored() {
    // Spec § 16 "buy on the curve": nearly sold out, the simulated buy is impossible.
    let almost_done = CurveState {
        real_token_reserves: 1_000,
        virtual_sol_reserves: 110 * SOL,
        real_sol_reserves: 80 * SOL,
        ..CurveState::INITIAL
    };
    let obs = TokenObservation {
        curve: measured(almost_done, 5),
        ..good()
    };
    let n = not_scored(run(&obs));
    assert_eq!(n.status, Status::Rejected);
    assert!(n.reasons.contains(&Reason::BuyNotPossible));
}

#[test]
fn the_slippage_factor_is_the_curve_simulation() {
    // The graded value is exactly what the curve module computes for the config's probe and fees.
    let obs = good();
    let curve = obs.curve.unwrap().value;
    let expected: u64 = curve
        .buy_slippage_bps(cfg().slippage_probe_lamports, cfg().fees)
        .unwrap();
    let s = scored(run(&obs));
    assert_eq!(
        factor_of(&s, Factor::Slippage).outcome,
        Outcome::Graded {
            value: expected,
            grade_bps: cfg().slippage_bps.grade(expected)
        }
    );
    // A deeper curve costs less to buy into.
    let deeper = TokenObservation {
        curve: measured(curve_with(40 * SOL), 5),
        ..good()
    };
    let deeper_s = scored(run(&deeper));
    assert!(
        factor_of(&deeper_s, Factor::Slippage).grade_bps()
            > factor_of(&s, Factor::Slippage).grade_bps()
    );
}

#[test]
fn artificial_volume_is_capped_whatever_the_rest_says() {
    let obs = TokenObservation {
        round_trip_share_bps: measured(4_000, 5),
        ..good()
    };
    // The filters do not look at round trips: the token is eligible…
    let s = scored(run(&obs));
    assert_eq!(s.status, Status::EligiblePaper);
    // …but the score names a critical risk and caps the total.
    assert!(s.risks.contains(&Risk::ArtificialVolume {
        round_trip_share_bps: 4_000,
        critical_from_bps: 3_000
    }));
    assert_eq!(s.capped_at, Some(40));
    assert!(
        s.uncapped_total > 40,
        "the cap must bite for this test to prove anything: {}",
        s.uncapped_total
    );
    assert_eq!(s.total, 40);
}

#[test]
fn the_critical_round_trip_threshold_is_inclusive() {
    let at = |bps| TokenObservation {
        round_trip_share_bps: measured(bps, 5),
        ..perfect()
    };
    // 3 000 bps is the threshold itself: critical. One below: only a poor grade.
    assert_eq!(scored(run_passing(&at(3_000))).capped_at, Some(40));
    assert_eq!(scored(run_passing(&at(2_999))).capped_at, None);
    // 100 % is impossible to exceed, and still critical.
    assert_eq!(scored(run_passing(&at(10_000))).capped_at, Some(40));
}

#[test]
fn a_perfect_token_with_artificial_volume_still_cannot_pass_the_cap() {
    let obs = TokenObservation {
        round_trip_share_bps: measured(10_000, 5),
        ..perfect()
    };
    let s = scored(run_passing(&obs));
    assert_eq!(s.total, 40);
    assert!(s.uncapped_total > 90, "everything else is excellent");
}

#[test]
fn a_critical_risk_never_raises_a_low_score() {
    // The cap is a ceiling, not a floor: a weak token stays weak. Everything is at the bad end.
    let obs = TokenObservation {
        round_trip_share_bps: measured(5_000, 5),
        creator_share_bps: measured(1_000, 5),
        early_buy_share_bps: measured(2_000, 5),
        creator_sold_bps: measured(5_000, 5),
        top10_share_bps: measured(4_000, 5),
        curve: measured(curve_with(6 * SOL), 5),
        distinct_buyers_5m: measured(15, 5),
        distinct_sellers_5m: measured(200, 5),
        volume_5m_lamports: measured(0, 5),
        trades_5m: measured(500, 5),
        ..good()
    };
    let s = scored(run_passing(&obs));
    assert!(s.uncapped_total < 40);
    assert_eq!(s.total, s.uncapped_total);
    assert_eq!(
        s.capped_at,
        Some(40),
        "the cap is in force even if it did not bite"
    );
}

#[test]
fn an_active_authority_is_a_critical_risk_even_if_the_filters_were_skipped() {
    let obs = TokenObservation {
        authorities: measured(
            Authorities {
                mint_active: true,
                freeze_active: false,
            },
            5,
        ),
        ..perfect()
    };
    // The real chain quarantines it…
    let n = not_scored(run(&obs));
    assert_eq!(n.status, Status::Quarantine);
    // …and the score alone, handed a passing verdict by mistake, still caps it.
    let s = scored(run_passing(&obs));
    assert!(s.risks.contains(&Risk::ActiveAuthority {
        mint: true,
        freeze: false
    }));
    assert_eq!(s.total, 40);
    assert_eq!(
        factor_of(&s, Factor::Authorities).outcome,
        Outcome::Graded {
            value: 1,
            grade_bps: 0
        }
    );
}

#[test]
fn a_watched_token_is_scored_and_its_near_limits_are_warnings() {
    let obs = TokenObservation {
        creator_share_bps: measured(950, 5), // within 10 % of the 1 000 limit
        ..good()
    };
    let s = scored(run(&obs));
    assert_eq!(s.status, Status::Watched);
    assert!(s.risks.contains(&Risk::NearFilterLimit {
        criterion: Criterion::CreatorShare,
        value: 950,
        limit: 1_000
    }));
    assert!(s.risks.iter().all(|r| r.level() == RiskLevel::Warning));
    assert_eq!(s.capped_at, None, "a warning never caps");
}

#[test]
fn not_scored_keeps_only_the_blocking_reasons() {
    // Rejected (creator) and Quarantine (authorities missing) at once: the Rejected reason is
    // the blocker, the milder one is left in the filter report.
    let obs = TokenObservation {
        creator_share_bps: measured(2_500, 5),
        authorities: None,
        ..good()
    };
    let n = not_scored(run(&obs));
    assert_eq!(n.status, Status::Rejected);
    assert!(n.reasons.iter().all(|r| r.status() == Status::Rejected));
    assert!(!n.reasons.is_empty());
    assert_eq!(n.now, NOW);
}

// ---------------------------------------------------------------------------------------------
// Missing data
// ---------------------------------------------------------------------------------------------

#[test]
fn the_score_measures_that_the_filters_ignore_are_missing_not_good() {
    // A token that passes the filters on filter data alone: the activity measures are absent.
    let obs = TokenObservation {
        volume_5m_lamports: None,
        trades_5m: None,
        distinct_sellers_5m: None,
        round_trip_share_bps: None,
        ..good()
    };
    let s = scored(run(&obs));
    let missing: Vec<Factor> = s.missing.iter().map(|m| m.factor).collect();
    assert_eq!(
        missing,
        [
            Factor::RoundTrips,
            Factor::Volume,
            Factor::BuyPressure,
            Factor::AverageTrade,
            Factor::TradesPerBuyer
        ]
    );
    assert!(s.missing.iter().all(|m| m.absence == Absence::NotObserved));
    for m in &s.missing {
        assert_eq!(factor_of(&s, m.factor).grade_bps(), 0, "missing earns 0");
        assert!(
            s.positives.iter().all(|p| p.factor != m.factor),
            "never a positive reason"
        );
    }
    assert_eq!(s.sub_scores.activity.points, 0);
    assert!(s.total < scored(run(&good())).total);
}

#[test]
fn confidence_drops_with_the_missing_data() {
    // Everything measured.
    assert_eq!(
        scored(run(&good())).confidence,
        Confidence {
            level: ConfidenceLevel::High,
            coverage_bps: 10_000
        }
    );
    // Only the round-trip measure missing: 4 of 5 security factors → (28 + 15 + 30 + 20) %.
    let one_missing = TokenObservation {
        round_trip_share_bps: None,
        ..good()
    };
    let c = scored(run(&one_missing)).confidence;
    assert_eq!(c.coverage_bps, 9_300);
    // Coverage alone would say High, but the missing one is a critical-risk signal: Medium at most.
    assert_eq!(c.level, ConfidenceLevel::Medium);
    // A non-critical gap of the same size keeps High (distinct sellers feed only buy pressure).
    let harmless_gap = TokenObservation {
        distinct_sellers_5m: None,
        ..good()
    };
    assert_eq!(
        scored(run(&harmless_gap)).confidence.level,
        ConfidenceLevel::High
    );
    // The whole activity pillar missing (volume, sellers, trades): 30 % gone.
    let no_activity = TokenObservation {
        volume_5m_lamports: None,
        trades_5m: None,
        distinct_sellers_5m: None,
        ..good()
    };
    let c = scored(run(&no_activity)).confidence;
    assert_eq!(c.level, ConfidenceLevel::Medium);
    assert!(c.coverage_bps < 9_000 && c.coverage_bps >= 6_000);
    // Only what the filters read: the four new measures missing.
    let filter_data_only = TokenObservation {
        volume_5m_lamports: None,
        trades_5m: None,
        distinct_sellers_5m: None,
        round_trip_share_bps: None,
        ..good()
    };
    let c = scored(run(&filter_data_only)).confidence;
    assert_eq!(c.level, ConfidenceLevel::Low);
    assert_eq!(c.coverage_bps, 5_633);
}

#[test]
fn an_unknown_risk_is_listed_but_is_not_a_critical_risk() {
    // Known limit of the design, kept visible: no data on round trips caps nothing. The gap is
    // reported in `missing` and costs confidence and the factor's points, but a token with an
    // unknown manipulation signal can outscore one with a known critical one.
    let unknown = TokenObservation {
        round_trip_share_bps: None,
        ..good()
    };
    let known_bad = TokenObservation {
        round_trip_share_bps: measured(9_000, 5),
        ..good()
    };
    let unknown_s = scored(run(&unknown));
    let bad_s = scored(run(&known_bad));
    assert!(unknown_s.capped_at.is_none());
    assert!(
        unknown_s
            .missing
            .iter()
            .any(|m| m.factor == Factor::RoundTrips)
    );
    assert!(unknown_s.total > bad_s.total);
}

#[test]
fn a_stale_future_or_corrupt_measure_is_missing_with_its_reason() {
    let max_age = cfg().max_data_age_secs;
    let obs = TokenObservation {
        // 5 minutes old: stale
        volume_5m_lamports: measured(9 * SOL, max_age + 1),
        // dated after `now`
        trades_5m: Some(Measured {
            value: 120,
            observed_at: NOW + 1,
        }),
        // 150 % of the volume cannot be
        round_trip_share_bps: measured(15_000, 5),
        ..good()
    };
    let s = scored(run_passing(&obs));
    let absence_of = |factor| match factor_of(&s, factor).outcome {
        Outcome::Missing(a) => a,
        Outcome::Graded { .. } => panic!("{factor:?} should be missing"),
    };
    assert_eq!(
        absence_of(Factor::Volume),
        Absence::Stale {
            age_secs: max_age + 1
        }
    );
    assert_eq!(absence_of(Factor::AverageTrade), absence_of(Factor::Volume));
    assert_eq!(
        absence_of(Factor::TradesPerBuyer),
        Absence::ObservedInTheFuture
    );
    assert_eq!(absence_of(Factor::RoundTrips), Absence::Unusable);
    assert!(
        s.capped_at.is_none(),
        "a corrupt share is missing data, not a measured critical risk"
    );
    // The age limit itself is still fresh.
    let at_limit = TokenObservation {
        volume_5m_lamports: measured(9 * SOL, max_age),
        ..good()
    };
    let s = scored(run_passing(&at_limit));
    assert!(matches!(
        factor_of(&s, Factor::Volume).outcome,
        Outcome::Graded { .. }
    ));
}

#[test]
fn ratios_with_a_zero_denominator_are_unusable_not_a_panic() {
    let obs = TokenObservation {
        distinct_buyers_5m: measured(0, 5),
        distinct_sellers_5m: measured(0, 5),
        trades_5m: measured(0, 5),
        ..good()
    };
    let s = scored(run_passing(&obs));
    for factor in [
        Factor::BuyPressure,
        Factor::AverageTrade,
        Factor::TradesPerBuyer,
    ] {
        assert_eq!(
            factor_of(&s, factor).outcome,
            Outcome::Missing(Absence::Unusable)
        );
    }
    // A completed or unpriceable curve cannot be graded for slippage, depth stays measurable.
    let done = CurveState {
        complete: true,
        ..curve_with(12 * SOL)
    };
    let s = scored(run_passing(&TokenObservation {
        curve: measured(done, 5),
        ..good()
    }));
    assert_eq!(
        factor_of(&s, Factor::Slippage).outcome,
        Outcome::Missing(Absence::Unusable)
    );
    // Depth goes through the same gate: a completed curve earns no depth points either.
    assert_eq!(
        factor_of(&s, Factor::CurveDepth).outcome,
        Outcome::Missing(Absence::Unusable)
    );
}

#[test]
fn an_inconsistent_curve_earns_no_depth_points() {
    // More real SOL than virtual SOL cannot exist: corrupt data must not look like a deep curve.
    let corrupt = CurveState {
        real_sol_reserves: 500 * SOL,
        ..curve_with(12 * SOL)
    };
    let s = scored(run_passing(&TokenObservation {
        curve: measured(corrupt, 5),
        ..good()
    }));
    assert_eq!(
        factor_of(&s, Factor::CurveDepth).outcome,
        Outcome::Missing(Absence::Unusable)
    );
}

#[test]
fn the_report_is_stable_and_carries_now() {
    let a = run(&good());
    assert_eq!(a, run(&good()));
    let later: ScoreReport = score(
        &good(),
        &evaluate(&good(), &ValidConfig::default(), NOW),
        &valid(),
        NOW,
    );
    assert_eq!(scored(later).now, NOW);
}

// ---------------------------------------------------------------------------------------------
// Property tests
// ---------------------------------------------------------------------------------------------

/// The numbers a token is built from, so the properties can move one at a time.
#[derive(Debug, Clone, Copy)]
struct Inputs {
    creator: u32,
    early: u32,
    sold: u32,
    round_trip: u32,
    spent_sol: u64,
    volume: u64,
    buyers: u32,
    sellers: u32,
    trades: u32,
    top10: u32,
}

fn arb_inputs() -> impl Strategy<Value = Inputs> {
    (
        0_u32..=1_000,
        0_u32..=2_000,
        0_u32..=5_000,
        0_u32..=6_000,
        6_u64..=60,
        0_u64..=40 * SOL,
        1_u32..=200,
        0_u32..=200,
        1_u32..=500,
        0_u32..=4_000,
    )
        .prop_map(
            |(
                creator,
                early,
                sold,
                round_trip,
                spent_sol,
                volume,
                buyers,
                sellers,
                trades,
                top10,
            )| {
                Inputs {
                    creator,
                    early,
                    sold,
                    round_trip,
                    spent_sol,
                    volume,
                    buyers,
                    sellers,
                    trades,
                    top10,
                }
            },
        )
}

fn obs_from(i: &Inputs) -> TokenObservation {
    TokenObservation {
        created_at: Some(NOW - 300),
        curve: measured(curve_with(i.spent_sol * SOL), 5),
        distinct_buyers_5m: measured(i.buyers, 5),
        creator_share_bps: measured(i.creator, 5),
        early_buy_share_bps: measured(i.early, 5),
        top10_share_bps: measured(i.top10, 5),
        creator_sold_bps: measured(i.sold, 5),
        authorities: measured(NO_AUTHORITY, 5),
        volume_5m_lamports: measured(i.volume, 5),
        trades_5m: measured(i.trades, 5),
        distinct_sellers_5m: measured(i.sellers, 5),
        round_trip_share_bps: measured(i.round_trip, 5),
    }
}

/// Moves measure number `which` (0..10) toward "better" by `step` (1..=5) units of its own size.
fn improve(mut i: Inputs, which: usize, step: u32) -> Inputs {
    match which {
        0 => i.creator = i.creator.saturating_sub(step * 100),
        1 => i.early = i.early.saturating_sub(step * 100),
        2 => i.sold = i.sold.saturating_sub(step * 100),
        3 => i.round_trip = i.round_trip.saturating_sub(step * 100),
        4 => i.spent_sol += u64::from(step), // at least 1 SOL: far above the rounding noise
        5 => i.volume += u64::from(step) * SOL,
        6 => i.sellers = i.sellers.saturating_sub(step * 10),
        7 => i.buyers += step * 10,
        // fewer trades for the same volume and buyers: bigger trades, fewer repeats per buyer
        8 => i.trades = i.trades.saturating_sub(step * 20).max(1),
        _ => i.top10 = i.top10.saturating_sub(step * 200),
    }
    i
}

/// Empties measure number `which` (0..=10): "the worker could not measure it".
fn blank(mut obs: TokenObservation, which: usize) -> TokenObservation {
    match which {
        0 => obs.creator_share_bps = None,
        1 => obs.early_buy_share_bps = None,
        2 => obs.creator_sold_bps = None,
        3 => obs.round_trip_share_bps = None,
        4 => obs.curve = None,
        5 => obs.volume_5m_lamports = None,
        6 => obs.distinct_sellers_5m = None,
        7 => obs.distinct_buyers_5m = None,
        8 => obs.trades_5m = None,
        9 => obs.top10_share_bps = None,
        _ => obs.authorities = None,
    }
    obs
}

/// Any filter config, valid or not (`validate` sorts them out).
fn arb_filter_config() -> impl Strategy<Value = FilterConfig> {
    (
        (
            0_u64..=600,
            0_u64..=100 * SOL,
            0_u32..=500,
            0_u32..=10_000,
            0_u32..=10_000,
            0_u32..=10_000,
        ),
        (
            1_u64..=5 * SOL,
            0_u64..=2_000,
            0_u32..=10_000,
            0_u64..=600,
            0_u32..=10_000,
            0_u64..=300,
            0_u64..=300,
        ),
    )
        .prop_filter_map(
            "fee total above 100 %",
            |(
                (age, real_sol, buyers, creator, early, top10),
                (probe, slippage, sold, data_age, margin, protocol, creator_fee),
            )| {
                Some(FilterConfig {
                    min_age_secs: age,
                    min_real_sol_lamports: real_sol,
                    min_distinct_buyers_5m: buyers,
                    max_creator_share_bps: creator,
                    max_early_buy_share_bps: early,
                    max_top10_share_bps: top10,
                    slippage_probe_lamports: probe,
                    max_slippage_bps: slippage,
                    max_creator_sold_bps: sold,
                    max_data_age_secs: data_age,
                    borderline_margin_bps: margin,
                    fees: FeeBps::new(protocol, creator_fee).ok()?,
                })
            },
        )
}

proptest! {
    /// Every filter config `evaluate` accepts gives a score config: the score never refuses a
    /// config the filters run with.
    #[test]
    fn prop_every_valid_filter_config_gives_a_score_config(filters in arb_filter_config()) {
        if let Ok(valid) = filters.validate() {
            let built = ScoreConfig::for_filters(&valid);
            prop_assert!(built.is_ok(), "{:?} refused: {:?}", filters, built.err());
        }
    }

    #[test]
    fn prop_ramp_is_bounded_and_monotone(
        worst in any::<u64>(),
        best in any::<u64>(),
        a in any::<u64>(),
        b in any::<u64>(),
    ) {
        prop_assume!(worst != best);
        let ramp = Ramp::new(worst, best);
        prop_assert!(ramp.grade(a) <= 10_000);
        // Moving a value toward `best` never lowers its grade.
        let (lo, hi) = if a <= b { (a, b) } else { (b, a) };
        if best > worst {
            prop_assert!(ramp.grade(lo) <= ramp.grade(hi));
        } else {
            prop_assert!(ramp.grade(lo) >= ramp.grade(hi));
        }
    }

    /// Whatever the measures: the total is out of 100, the pillars add up, the grades are bounded,
    /// and the same inputs give the same report.
    #[test]
    fn prop_score_is_bounded_consistent_and_deterministic(i in arb_inputs(), which in 0_usize..=11) {
        let obs = if which <= 10 { blank(obs_from(&i), which) } else { obs_from(&i) };
        let s = scored(run_passing(&obs));
        prop_assert!(s.total <= 100);
        prop_assert!(s.total <= s.uncapped_total);
        prop_assert_eq!(s.uncapped_total, s.sub_scores.total());
        prop_assert!(s.factors.iter().all(|f| f.grade_bps() <= 10_000));
        for pillar in Pillar::ALL {
            let sub = s.sub_scores.of(pillar);
            prop_assert!(sub.points <= sub.max);
        }
        prop_assert_eq!(&s, &scored(run_passing(&obs)));
    }

    /// A critical risk is never compensated: the total stays under the cap.
    #[test]
    fn prop_critical_risk_caps_the_total(
        i in arb_inputs(),
        round_trip in 3_000_u32..=10_000,
        authority in any::<bool>(),
    ) {
        let mut obs = obs_from(&Inputs { round_trip, ..i });
        if authority {
            obs.authorities = measured(
                Authorities { mint_active: true, freeze_active: authority },
                5,
            );
        }
        let s = scored(run_passing(&obs));
        prop_assert!(s.risks.iter().any(|r| r.level() == RiskLevel::Critical));
        prop_assert!(s.total <= cfg().critical_cap_points);
    }

    /// Improving one measure never lowers the score (nor any pillar's points, cap aside).
    #[test]
    fn prop_improving_a_measure_never_lowers_the_score(
        i in arb_inputs(),
        which in 0_usize..10,
        step in 1_u32..=5,
    ) {
        let before = scored(run_passing(&obs_from(&i)));
        let after = scored(run_passing(&obs_from(&improve(i, which, step))));
        prop_assert!(
            after.total >= before.total,
            "measure {which} by {step}: {} → {}",
            before.total,
            after.total
        );
        prop_assert!(after.uncapped_total >= before.uncapped_total);
    }

    /// Missing data is never better than the data: blanking a measure never raises the score,
    /// unless that measure was itself the critical risk (an unknown risk is not a known one).
    #[test]
    fn prop_missing_data_is_never_better_than_the_data(i in arb_inputs(), which in 0_usize..=10) {
        let present = scored(run_passing(&obs_from(&i)));
        let absent = scored(run_passing(&blank(obs_from(&i), which)));
        prop_assert!(absent.uncapped_total <= present.uncapped_total);
        prop_assume!(!(present.capped_at.is_some() && absent.capped_at.is_none()));
        prop_assert!(absent.total <= present.total);
        prop_assert!(absent.confidence.coverage_bps <= present.confidence.coverage_bps);
    }

    /// The gate: a score exists exactly when the filters say `EligiblePaper` or `Watched`.
    #[test]
    fn prop_only_eligible_and_watched_tokens_are_scored(
        i in arb_inputs(),
        age in 0_u64..=400,
        which in 0_usize..=11,
    ) {
        let mut obs = obs_from(&i);
        obs.created_at = Some(NOW - age);
        if which <= 10 {
            obs = blank(obs, which);
        }
        let filter: FilterReport = evaluate(&obs, &ValidConfig::default(), NOW);
        let report: ScoreReport = score(&obs, &filter, &valid(), NOW);
        match filter.status {
            Status::EligiblePaper | Status::Watched => {
                let s = scored(report);
                prop_assert_eq!(s.status, filter.status);
            }
            Status::Quarantine | Status::Rejected => {
                let n = not_scored(report);
                prop_assert_eq!(n.status, filter.status);
                prop_assert!(!n.reasons.is_empty());
            }
        }
    }
}
