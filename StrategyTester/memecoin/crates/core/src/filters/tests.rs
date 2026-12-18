//! Tests of the filters: the spec § 16 fixtures, then property tests.

use proptest::prelude::*;

use super::*;
use crate::curve::{CurveState, FeeBps, LAMPORTS_PER_SOL};

/// A fixed "now" so every test is reproducible.
const NOW: u64 = 1_800_000_000;

fn cfg() -> FilterConfig {
    FilterConfig::default()
}

fn valid() -> ValidConfig {
    ValidConfig::default()
}

/// Validates a config built for a test; fails loudly if the test's own config is invalid.
fn checked(config: FilterConfig) -> ValidConfig {
    config.validate().expect("the test config must be valid")
}

fn measured<T>(value: T, secs_ago: u64) -> Option<Measured<T>> {
    Some(Measured {
        value,
        observed_at: NOW - secs_ago,
    })
}

/// A curve that took `sol` lamports of buys at 100 + 50 bps fees (real SOL ≈ `sol` minus fees).
fn curve_with(sol: u64) -> CurveState {
    let state = CurveState::INITIAL;
    let fees = FeeBps::new(100, 50).unwrap();
    state.buy(sol, fees).unwrap().1
}

/// Spec fixture "healthy token": clears every threshold with room to spare.
fn healthy() -> TokenObservation {
    TokenObservation {
        created_at: Some(NOW - 300),
        curve: measured(curve_with(12 * LAMPORTS_PER_SOL), 5),
        distinct_buyers_5m: measured(40, 5),
        creator_share_bps: measured(300, 5),
        early_buy_share_bps: measured(500, 5),
        top10_share_bps: measured(2_500, 5),
        creator_sold_bps: measured(0, 5),
        authorities: measured(
            Authorities {
                mint_active: false,
                freeze_active: false,
            },
            5,
        ),
        ..TokenObservation::default()
    }
}

fn report(obs: &TokenObservation) -> FilterReport {
    evaluate(obs, &valid(), NOW)
}

// ---------------------------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------------------------

#[test]
fn default_config_is_valid_and_matches_the_spec() {
    let c = cfg();
    assert_eq!(c.validate(), Ok(valid()));
    assert_eq!(c.min_age_secs, 60);
    assert_eq!(c.min_real_sol_lamports, 5_000_000_000);
    assert_eq!(c.min_distinct_buyers_5m, 15);
    assert_eq!(c.max_creator_share_bps, 1_000);
    assert_eq!(c.max_early_buy_share_bps, 2_000);
    assert_eq!(c.max_top10_share_bps, 4_000);
    assert_eq!(c.slippage_probe_lamports, 500_000_000);
    assert_eq!(c.max_slippage_bps, 500);
    assert_eq!(c.max_creator_sold_bps, 5_000);
}

#[test]
fn incoherent_thresholds_are_refused() {
    let bad = [
        (
            "max_creator_share_bps",
            FilterConfig {
                max_creator_share_bps: 10_001,
                ..cfg()
            },
        ),
        (
            "max_top10_share_bps",
            FilterConfig {
                max_top10_share_bps: 10_001,
                ..cfg()
            },
        ),
        (
            "max_creator_sold_bps",
            FilterConfig {
                max_creator_sold_bps: 20_000,
                ..cfg()
            },
        ),
        (
            "max_early_buy_share_bps",
            FilterConfig {
                max_early_buy_share_bps: 10_001,
                ..cfg()
            },
        ),
        // slippage is measured fees included: a limit at or under the 150 bps fee floor
        // would reject every token
        (
            "max_slippage_bps",
            FilterConfig {
                max_slippage_bps: 150,
                ..cfg()
            },
        ),
        (
            "max_slippage_bps",
            FilterConfig {
                max_slippage_bps: 0,
                ..cfg()
            },
        ),
        (
            "borderline_margin_bps",
            FilterConfig {
                borderline_margin_bps: 10_000,
                ..cfg()
            },
        ),
        // a probe the fees eat entirely, and one larger than the curve sells
        (
            "slippage_probe_lamports",
            FilterConfig {
                slippage_probe_lamports: 1,
                ..cfg()
            },
        ),
        (
            "slippage_probe_lamports",
            FilterConfig {
                slippage_probe_lamports: u64::MAX,
                ..cfg()
            },
        ),
        (
            "min_real_sol_lamports",
            FilterConfig {
                min_real_sol_lamports: 0,
                ..cfg()
            },
        ),
        (
            "min_distinct_buyers_5m",
            FilterConfig {
                min_distinct_buyers_5m: 0,
                ..cfg()
            },
        ),
        (
            "slippage_probe_lamports",
            FilterConfig {
                slippage_probe_lamports: 0,
                ..cfg()
            },
        ),
        (
            "max_data_age_secs",
            FilterConfig {
                max_data_age_secs: 0,
                ..cfg()
            },
        ),
    ];
    for (field, config) in bad {
        let error = config.validate().unwrap_err();
        assert_eq!(error.field, field);
    }
}

// ---------------------------------------------------------------------------------------------
// Fixtures of the spec § 16
// ---------------------------------------------------------------------------------------------

#[test]
fn healthy_token_is_eligible_with_no_reason() {
    let r = report(&healthy());
    assert_eq!(r.status, Status::EligiblePaper);
    assert!(r.reasons.is_empty());
}

#[test]
fn thin_curve_is_rejected() {
    let obs = TokenObservation {
        curve: measured(curve_with(2 * LAMPORTS_PER_SOL), 5),
        ..healthy()
    };
    let r = report(&obs);
    assert_eq!(r.status, Status::Rejected);
    assert!(matches!(
        r.reasons[0],
        Reason::BelowMinimum {
            criterion: Criterion::CurveDepth,
            min: 5_000_000_000,
            ..
        }
    ));
}

#[test]
fn concentrated_creator_is_rejected_with_value_and_threshold() {
    let obs = TokenObservation {
        creator_share_bps: measured(2_500, 5),
        ..healthy()
    };
    assert_eq!(
        report(&obs).reasons,
        vec![Reason::AboveMaximum {
            criterion: Criterion::CreatorShare,
            value: 2_500,
            max: 1_000
        }]
    );
}

#[test]
fn bundled_launch_is_rejected() {
    let obs = TokenObservation {
        early_buy_share_bps: measured(3_500, 5),
        ..healthy()
    };
    let r = report(&obs);
    assert_eq!(r.status, Status::Rejected);
    assert_eq!(
        r.reasons,
        vec![Reason::AboveMaximum {
            criterion: Criterion::EarlyBuys,
            value: 3_500,
            max: 2_000
        }]
    );
}

#[test]
fn too_recent_token_is_rejected() {
    let obs = TokenObservation {
        created_at: Some(NOW - 20),
        ..healthy()
    };
    assert_eq!(
        report(&obs).reasons,
        vec![Reason::BelowMinimum {
            criterion: Criterion::Age,
            value: 20,
            min: 60
        }]
    );
}

#[test]
fn stale_data_is_quarantined_never_green() {
    let obs = TokenObservation {
        curve: measured(curve_with(12 * LAMPORTS_PER_SOL), 600),
        ..healthy()
    };
    let r = report(&obs);
    assert_eq!(r.status, Status::Quarantine);
    assert_eq!(
        r.reasons,
        vec![Reason::Stale {
            criterion: Criterion::Curve,
            age_secs: 600,
            max_age_secs: 60
        }]
    );
}

#[test]
fn active_authority_is_quarantined() {
    let obs = TokenObservation {
        authorities: measured(
            Authorities {
                mint_active: false,
                freeze_active: true,
            },
            5,
        ),
        ..healthy()
    };
    let r = report(&obs);
    assert_eq!(r.status, Status::Quarantine);
    assert_eq!(
        r.reasons,
        vec![Reason::ActiveAuthority {
            mint: false,
            freeze: true
        }]
    );
}

#[test]
fn creator_dumping_is_rejected() {
    let obs = TokenObservation {
        creator_sold_bps: measured(6_000, 5),
        ..healthy()
    };
    assert_eq!(
        report(&obs).reasons,
        vec![Reason::AboveMaximum {
            criterion: Criterion::CreatorSells,
            value: 6_000,
            max: 5_000
        }]
    );
}

#[test]
fn exactly_at_the_limit_passes_but_is_only_watched() {
    // "≤ 10 %" accepts exactly 10 %; sitting on the limit is inside the safety margin.
    let obs = TokenObservation {
        creator_share_bps: measured(1_000, 5),
        ..healthy()
    };
    let r = report(&obs);
    assert_eq!(r.status, Status::Watched);
    assert_eq!(
        r.reasons,
        vec![Reason::NearThreshold {
            criterion: Criterion::CreatorShare,
            value: 1_000,
            limit: 1_000
        }]
    );
}

#[test]
fn minimum_side_margin_works_too() {
    // age min 60 s, margin 10 % → comfortable from 66 s.
    for (age, expected) in [
        (59, Status::Rejected),
        (60, Status::Watched),
        (65, Status::Watched),
        (66, Status::EligiblePaper),
    ] {
        let obs = TokenObservation {
            created_at: Some(NOW - age),
            ..healthy()
        };
        assert_eq!(report(&obs).status, expected, "age {age}");
    }
}

#[test]
fn margin_zero_switches_the_watched_rule_off() {
    let config = FilterConfig {
        borderline_margin_bps: 0,
        ..cfg()
    };
    let obs = TokenObservation {
        creator_share_bps: measured(1_000, 5),
        ..healthy()
    };
    assert_eq!(
        evaluate(&obs, &checked(config), NOW).status,
        Status::EligiblePaper
    );
}

// ---------------------------------------------------------------------------------------------
// Rules of the decision
// ---------------------------------------------------------------------------------------------

#[test]
fn nothing_measured_is_quarantine_with_one_reason_per_criterion() {
    let r = report(&TokenObservation::default());
    assert_eq!(r.status, Status::Quarantine);
    // age, curve, buyers, creator share, early buys, top holders, creator sells, authorities
    assert_eq!(r.reasons.len(), 8);
    assert!(
        r.reasons
            .iter()
            .all(|reason| matches!(reason, Reason::Missing { .. }))
    );
}

#[test]
fn rejection_wins_over_quarantine_and_no_reason_is_lost() {
    let obs = TokenObservation {
        creator_share_bps: measured(2_500, 5),   // → Rejected
        early_buy_share_bps: measured(3_500, 5), // → Rejected
        top10_share_bps: None,                   // → Quarantine (missing)
        authorities: measured(
            Authorities {
                mint_active: true,
                freeze_active: false,
            },
            5,
        ), // → Quarantine
        ..healthy()
    };
    let r = report(&obs);
    assert_eq!(r.status, Status::Rejected);
    assert_eq!(
        r.reasons.len(),
        4,
        "every failing criterion is reported: {:?}",
        r.reasons
    );
}

#[test]
fn a_measurement_from_the_future_is_quarantined() {
    let obs = TokenObservation {
        distinct_buyers_5m: Some(Measured {
            value: 40,
            observed_at: NOW + 10,
        }),
        created_at: Some(NOW + 1),
        ..healthy()
    };
    let r = report(&obs);
    assert_eq!(r.status, Status::Quarantine);
    assert_eq!(
        r.reasons,
        vec![
            Reason::ObservedInTheFuture {
                criterion: Criterion::Age
            },
            Reason::ObservedInTheFuture {
                criterion: Criterion::Buyers
            },
        ]
    );
}

#[test]
fn a_complete_curve_is_rejected() {
    let done = CurveState {
        complete: true,
        ..curve_with(12 * LAMPORTS_PER_SOL)
    };
    let obs = TokenObservation {
        curve: measured(done, 5),
        ..healthy()
    };
    assert_eq!(report(&obs).reasons, vec![Reason::CurveComplete]);
}

#[test]
fn a_curve_that_cannot_sell_the_probe_is_rejected() {
    // Nearly sold out: fewer tokens left than a 0.5 SOL buy would deliver.
    let almost_done = CurveState {
        real_token_reserves: 1_000,
        virtual_sol_reserves: 110 * LAMPORTS_PER_SOL,
        real_sol_reserves: 80 * LAMPORTS_PER_SOL,
        ..CurveState::INITIAL
    };
    let obs = TokenObservation {
        curve: measured(almost_done, 5),
        ..healthy()
    };
    let r = report(&obs);
    assert_eq!(r.status, Status::Rejected);
    assert!(r.reasons.contains(&Reason::BuyNotPossible));
}

#[test]
fn an_unreadable_curve_is_quarantined() {
    let broken = CurveState {
        virtual_sol_reserves: 0,
        ..curve_with(12 * LAMPORTS_PER_SOL)
    };
    let obs = TokenObservation {
        curve: measured(broken, 5),
        ..healthy()
    };
    let r = report(&obs);
    assert_eq!(r.status, Status::Quarantine);
    assert!(r.reasons.contains(&Reason::CurveUnreadable {
        error: crate::CoreError::EmptyReserves
    }));
}

#[test]
fn slippage_counts_the_fees() {
    // On the healthy curve, 0.5 SOL costs well under 5 %; with 4.9 % of fees it goes over.
    let config = FilterConfig {
        fees: FeeBps::new(450, 40).unwrap(),
        ..cfg()
    };
    let r = evaluate(&healthy(), &checked(config), NOW);
    assert_eq!(r.status, Status::Rejected);
    assert!(r.reasons.iter().any(|reason| matches!(
        reason,
        Reason::AboveMaximum {
            criterion: Criterion::Slippage,
            max: 500,
            ..
        }
    )));
}

// ---------------------------------------------------------------------------------------------
// Property tests: random observations, the rules must always hold
// ---------------------------------------------------------------------------------------------

/// A random optional measurement, mostly present and fresh, with rare faults:
/// 95 % present; observed 90 % fresh, 5 % stale, 5 % in the future.
fn arb_measured<T: std::fmt::Debug + Clone + 'static>(
    value: impl Strategy<Value = T> + 'static,
) -> impl Strategy<Value = Option<Measured<T>>> {
    let observed_at = prop_oneof![
        18 => (NOW - 60)..=NOW,
        1 => (NOW - 200)..=(NOW - 61),
        1 => (NOW + 1)..=(NOW + 5),
    ];
    prop::option::weighted(
        0.95,
        (value, observed_at).prop_map(|(value, observed_at)| Measured { value, observed_at }),
    )
}

/// A random but valid curve: fresh, after a random buy, sometimes graduated.
fn arb_curve() -> impl Strategy<Value = CurveState> {
    (0_u64..=9 * LAMPORTS_PER_SOL, prop::bool::weighted(0.03)).prop_map(|(sol, complete)| {
        let state = if sol == 0 {
            CurveState::INITIAL
        } else {
            curve_or_initial(sol)
        };
        CurveState { complete, ..state }
    })
}

fn curve_or_initial(sol: u64) -> CurveState {
    let fees = FeeBps::new(100, 50).unwrap();
    CurveState::INITIAL
        .buy(sol, fees)
        .map(|(_, next)| next)
        .unwrap_or(CurveState::INITIAL)
}

/// Values are drawn on both sides of each default threshold (up to 30 % past it), so every
/// status is reachable; `generator_reaches_every_status` guards that.
fn arb_observation() -> impl Strategy<Value = TokenObservation> {
    (
        prop::option::weighted(0.95, (NOW - 120)..=(NOW - 30)),
        arb_measured(arb_curve()),
        arb_measured(8_u32..=30),
        arb_measured(0_u32..=1_300),
        arb_measured(0_u32..=2_600),
        arb_measured(0_u32..=5_200),
        arb_measured(0_u32..=6_500),
        arb_measured(
            (prop::bool::weighted(0.1), prop::bool::weighted(0.1)).prop_map(
                |(mint_active, freeze_active)| Authorities {
                    mint_active,
                    freeze_active,
                },
            ),
        ),
    )
        .prop_map(
            |(created_at, curve, buyers, creator, early, top10, sold, authorities)| {
                TokenObservation {
                    created_at,
                    curve,
                    distinct_buyers_5m: buyers,
                    creator_share_bps: creator,
                    early_buy_share_bps: early,
                    top10_share_bps: top10,
                    creator_sold_bps: sold,
                    authorities,
                    ..TokenObservation::default()
                }
            },
        )
}

#[test]
fn generator_reaches_every_status() {
    use proptest::strategy::ValueTree;
    use proptest::test_runner::TestRunner;

    let mut runner = TestRunner::deterministic();
    let mut seen = [false; 4];
    for _ in 0..5_000 {
        let obs = arb_observation().new_tree(&mut runner).unwrap().current();
        seen[report(&obs).status as usize] = true; // EligiblePaper = 0 … Rejected = 3
    }
    assert_eq!(seen, [true; 4], "the generator must reach every status");
}

/// Empties measurement number `which` (0..=7): "the worker could not measure it".
fn blank(mut obs: TokenObservation, which: usize) -> TokenObservation {
    match which {
        0 => obs.created_at = None,
        1 => obs.curve = None,
        2 => obs.distinct_buyers_5m = None,
        3 => obs.creator_share_bps = None,
        4 => obs.early_buy_share_bps = None,
        5 => obs.top10_share_bps = None,
        6 => obs.creator_sold_bps = None,
        _ => obs.authorities = None,
    }
    obs
}

/// Dates measurement number `which` (0..=6) `secs_ago` seconds before `NOW`.
fn age_measurement(mut obs: TokenObservation, which: usize, secs_ago: u64) -> TokenObservation {
    let observed_at = NOW - secs_ago;
    match which {
        0 => obs.curve = obs.curve.map(|m| Measured { observed_at, ..m }),
        1 => {
            obs.distinct_buyers_5m = obs
                .distinct_buyers_5m
                .map(|m| Measured { observed_at, ..m })
        }
        2 => obs.creator_share_bps = obs.creator_share_bps.map(|m| Measured { observed_at, ..m }),
        3 => {
            obs.early_buy_share_bps = obs
                .early_buy_share_bps
                .map(|m| Measured { observed_at, ..m })
        }
        4 => obs.top10_share_bps = obs.top10_share_bps.map(|m| Measured { observed_at, ..m }),
        5 => obs.creator_sold_bps = obs.creator_sold_bps.map(|m| Measured { observed_at, ..m }),
        _ => obs.authorities = obs.authorities.map(|m| Measured { observed_at, ..m }),
    }
    obs
}

/// Makes the filters stricter in one place (0..=8 thresholds, 9 = data age, 10 = margin).
fn harden(mut c: FilterConfig, which: usize) -> FilterConfig {
    match which {
        0 => c.min_age_secs = c.min_age_secs * 2 + 1,
        1 => c.min_real_sol_lamports *= 2,
        2 => c.min_distinct_buyers_5m *= 2,
        3 => c.max_creator_share_bps /= 2,
        4 => c.max_early_buy_share_bps /= 2,
        5 => c.max_top10_share_bps /= 2,
        6 => c.max_creator_sold_bps /= 2,
        7 => c.max_slippage_bps /= 2,
        8 => c.borderline_margin_bps = (c.borderline_margin_bps + 1_000).min(9_999),
        9 => c.max_data_age_secs = (c.max_data_age_secs / 2).max(1),
        _ => unreachable!("harden: no such threshold"),
    }
    c
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(1_000))]

    /// A missing measurement never yields a green light: at best a quarantine.
    #[test]
    fn prop_missing_data_is_never_accepted(obs in arb_observation(), which in 0_usize..8) {
        let report = evaluate(&blank(obs, which), &valid(), NOW);
        prop_assert!(report.status >= Status::Quarantine, "{:?}", report);
    }

    /// A stale measurement (older than the allowed age) never yields a green light, even on an
    /// otherwise healthy token.
    #[test]
    fn prop_stale_data_is_never_accepted(which in 0_usize..7, extra in 1_u64..100_000) {
        let stale_secs = cfg().max_data_age_secs + extra;
        let report = evaluate(&age_measurement(healthy(), which, stale_secs), &valid(), NOW);
        prop_assert!(report.status >= Status::Quarantine, "{:?}", report);
    }

    /// Making a threshold stricter never makes a token look better.
    #[test]
    fn prop_a_stricter_threshold_never_improves_the_status(
        obs in arb_observation(),
        which in 0_usize..9,
    ) {
        let base = evaluate(&obs, &valid(), NOW).status;
        let strict = evaluate(&obs, &checked(harden(cfg(), which)), NOW).status;
        prop_assert!(strict >= base, "{base:?} -> {strict:?}");
    }

    /// Tightening anything (data age included) never turns a non-accepted token into an accepted
    /// one. Data age is special: a stale value is no longer judged, so Rejected may become
    /// Quarantine, but never `Watched` / `EligiblePaper`.
    #[test]
    fn prop_a_rejected_token_never_becomes_accepted(
        obs in arb_observation(),
        which in 0_usize..10,
    ) {
        let base = evaluate(&obs, &valid(), NOW).status;
        let strict = evaluate(&obs, &checked(harden(cfg(), which)), NOW).status;
        if base >= Status::Quarantine {
            prop_assert!(strict >= Status::Quarantine, "{base:?} -> {strict:?}");
        }
    }

    /// Same input, same output, and the report is consistent with itself:
    /// the status is the worst reason, and `EligiblePaper` means "no reason at all".
    #[test]
    fn prop_evaluation_is_deterministic_and_consistent(obs in arb_observation()) {
        let first = evaluate(&obs, &valid(), NOW);
        let second = evaluate(&obs, &valid(), NOW);
        prop_assert_eq!(&first, &second);
        let worst = first.reasons.iter().map(Reason::status).max();
        prop_assert_eq!(first.status, worst.unwrap_or(Status::EligiblePaper));
        prop_assert_eq!(first.status == Status::EligiblePaper, first.reasons.is_empty());
    }

    /// Fully wild thresholds: `validate` never panics, and whatever it accepts, `evaluate`
    /// never panics either (`now` included). Invalid configs cannot reach `evaluate`.
    #[test]
    fn prop_a_wild_config_never_panics(
        obs in arb_observation(),
        age in any::<u64>(), sol in 0_u64..=100 * LAMPORTS_PER_SOL, buyers in 0_u32..=100,
        share in 0_u32..=11_000, margin in 0_u32..=10_500, data_age in 0_u64..=1_000,
        probe in 0_u64..=100 * LAMPORTS_PER_SOL, slip in any::<u64>(),
        protocol in 0_u64..=5_000, creator in 0_u64..=5_000,
        wild_now in prop::bool::weighted(0.1), now_any in any::<u64>(),
    ) {
        // Mostly the realistic `NOW`, so the threshold maths is actually reached.
        let now = if wild_now { now_any } else { NOW };
        let wild = FilterConfig {
            min_age_secs: age,
            min_real_sol_lamports: sol,
            min_distinct_buyers_5m: buyers,
            max_creator_share_bps: share,
            max_early_buy_share_bps: share,
            max_top10_share_bps: share,
            slippage_probe_lamports: probe,
            max_slippage_bps: slip,
            max_creator_sold_bps: share,
            max_data_age_secs: data_age,
            borderline_margin_bps: margin,
            fees: FeeBps::new(protocol, creator).unwrap(),
        };
        if let Ok(accepted) = wild.validate() {
            let _ = evaluate(&obs, &accepted, now);
        }
    }

    /// `validate` itself never panics, whatever the numbers (u64::MAX included).
    #[test]
    fn prop_validate_never_panics(
        a in any::<u64>(), b in any::<u64>(), c in any::<u32>(), d in any::<u32>(),
        protocol in 0_u64..=10_000, creator in 0_u64..=10_000,
    ) {
        let wild = FilterConfig {
            min_age_secs: a,
            min_real_sol_lamports: b,
            min_distinct_buyers_5m: c,
            max_creator_share_bps: d,
            max_early_buy_share_bps: d,
            max_top10_share_bps: d,
            slippage_probe_lamports: a,
            max_slippage_bps: b,
            max_creator_sold_bps: d,
            max_data_age_secs: a,
            borderline_margin_bps: d,
            fees: FeeBps::new(protocol, creator).unwrap_or(FeeBps::ZERO),
        };
        let _ = wild.validate();
    }
}

// ---------------------------------------------------------------------------------------------
// Boundaries and rules added after review
// ---------------------------------------------------------------------------------------------

fn creator_share_status(bps: u32) -> Status {
    let obs = TokenObservation {
        creator_share_bps: measured(bps, 5),
        ..healthy()
    };
    report(&obs).status
}

#[test]
fn max_side_boundaries_are_pinned() {
    // limit 1 000, margin 10 % → comfortable up to 900
    for (bps, expected) in [
        (900, Status::EligiblePaper),
        (901, Status::Watched),
        (1_000, Status::Watched),
        (1_001, Status::Rejected),
    ] {
        assert_eq!(creator_share_status(bps), expected, "{bps} bps");
    }
}

#[test]
fn data_age_boundary_is_pinned() {
    // max_data_age_secs = 60: exactly 60 s old is fresh, 61 s is stale.
    for (secs_ago, expected) in [
        (59, Status::EligiblePaper),
        (60, Status::EligiblePaper),
        (61, Status::Quarantine),
    ] {
        let obs = TokenObservation {
            top10_share_bps: measured(2_500, secs_ago),
            ..healthy()
        };
        assert_eq!(report(&obs).status, expected, "{secs_ago} s old");
    }
}

#[test]
fn near_threshold_works_on_every_criterion_kind() {
    // Buyers: min 15, comfortable from 17 (ceil 16.5).
    let buyers = TokenObservation {
        distinct_buyers_5m: measured(16, 5),
        ..healthy()
    };
    assert_eq!(
        report(&buyers).reasons,
        vec![Reason::NearThreshold {
            criterion: Criterion::Buyers,
            value: 16,
            limit: 15
        }]
    );
    // Curve depth: min 5 SOL, a curve holding a bit over 5 SOL.
    let depth = TokenObservation {
        curve: measured(curve_with(5_300_000_000), 5),
        ..healthy()
    };
    let r = report(&depth);
    assert_eq!(r.status, Status::Watched);
    assert!(matches!(
        r.reasons[0],
        Reason::NearThreshold {
            criterion: Criterion::CurveDepth,
            ..
        }
    ));
}

#[test]
fn watched_reason_stays_listed_next_to_a_rejection() {
    let obs = TokenObservation {
        creator_share_bps: measured(1_000, 5),   // Watched
        early_buy_share_bps: measured(3_500, 5), // Rejected
        ..healthy()
    };
    let r = report(&obs);
    assert_eq!(r.status, Status::Rejected);
    assert_eq!(r.reasons.len(), 2);
}

#[test]
fn an_impossible_share_is_quarantined_not_rejected() {
    let obs = TokenObservation {
        top10_share_bps: measured(25_000, 5),
        ..healthy()
    };
    let r = report(&obs);
    assert_eq!(r.status, Status::Quarantine);
    assert_eq!(
        r.reasons,
        vec![Reason::OutOfRange {
            criterion: Criterion::TopHolders,
            value: 25_000
        }]
    );
}

#[test]
fn a_corrupt_curve_with_no_real_sol_is_quarantined_not_rejected() {
    // Zero virtual reserves AND real_sol below the depth minimum: unreadable wins over depth.
    let broken = CurveState {
        virtual_sol_reserves: 0,
        real_sol_reserves: 0,
        ..CurveState::INITIAL
    };
    let obs = TokenObservation {
        curve: measured(broken, 5),
        ..healthy()
    };
    let r = report(&obs);
    assert_eq!(r.status, Status::Quarantine);
    assert_eq!(r.reasons.len(), 1);
}

#[test]
fn validate_accepts_the_edges() {
    let edge = FilterConfig {
        max_creator_share_bps: 10_000,
        max_early_buy_share_bps: 10_000,
        max_top10_share_bps: 10_000,
        max_creator_sold_bps: 10_000,
        borderline_margin_bps: 9_999,
        ..cfg()
    };
    assert!(edge.validate().is_ok());
}

#[test]
fn a_valid_config_reads_like_a_plain_one_and_converts_back_and_forth() {
    let v = valid();
    assert_eq!(v.min_age_secs, 60); // read access through Deref
    assert_eq!(ValidConfig::try_from(cfg()), Ok(v));
    let bad = FilterConfig {
        max_data_age_secs: 0,
        ..cfg()
    };
    assert_eq!(
        ValidConfig::try_from(bad).unwrap_err().field,
        "max_data_age_secs"
    );
}

// ---------------------------------------------------------------------------------------------
// Measured::fresh_at — the one freshness rule shared by the filters and the score
// ---------------------------------------------------------------------------------------------

#[test]
fn fresh_at_accepts_up_to_the_max_age_included() {
    let m = Measured {
        value: 7_u32,
        observed_at: NOW - 60,
    };
    assert_eq!(m.fresh_at(NOW, 60), Ok(&7));
    assert_eq!(m.fresh_at(NOW - 60, 60), Ok(&7)); // observed exactly now: age 0
}

#[test]
fn fresh_at_refuses_a_stale_measurement_with_its_age() {
    let m = Measured {
        value: 7_u32,
        observed_at: NOW - 61,
    };
    assert_eq!(
        m.fresh_at(NOW, 60),
        Err(FreshnessError::Stale { age_secs: 61 })
    );
}

#[test]
fn fresh_at_refuses_a_measurement_from_the_future() {
    // A clock skew must never make data look fresh (and `now - observed_at` must not underflow).
    let m = Measured {
        value: 7_u32,
        observed_at: NOW + 1,
    };
    assert_eq!(m.fresh_at(NOW, 60), Err(FreshnessError::InTheFuture));
}

#[test]
fn config_error_new_names_the_field() {
    let err = ConfigError::new("max_data_age_secs", "must be greater than zero");
    assert_eq!(err.field, "max_data_age_secs");
    assert_eq!(
        err.to_string(),
        "invalid config: max_data_age_secs: must be greater than zero"
    );
}
