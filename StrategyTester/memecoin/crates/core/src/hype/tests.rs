//! Tests of the hype: what is usual, what is hot, and what cannot be said.

use proptest::prelude::*;

use super::*;

fn series(current: u64, usual: u64, points: usize) -> Series {
    Series {
        current: Some(current),
        history: vec![usual; points],
    }
}

/// Every measure at `percent` % of its usual level.
fn market_at(percent: u64) -> HypeInput {
    HypeInput {
        sol_price: series(150 * percent, 15_000, 30),
        creations: series(10 * percent, 1_000, 168),
        token_volume: series(20_000_000 * percent, 2_000_000_000, 168),
    }
}

fn outcome(report: &HypeReport, measure: HypeMeasure) -> HypeOutcome {
    let part = report.parts.iter().find(|part| part.measure == measure);
    part.unwrap().outcome
}

#[test]
fn the_weights_sum_to_100() {
    let sum: u32 = HypeMeasure::ALL.iter().map(|m| m.scale().weight).sum();
    assert_eq!(sum, HYPE_WEIGHTS_TOTAL);
}

#[test]
fn a_usual_market_is_in_the_middle() {
    let report = hype(&market_at(100));
    assert_eq!(report.total, Some(50));
    let points: Vec<(u32, u32)> = report.parts.iter().map(|p| (p.points, p.max)).collect();
    assert_eq!(points, [(20, 40), (15, 30), (15, 30)]);
    assert_eq!(
        outcome(&report, HypeMeasure::SolPrice),
        HypeOutcome::Graded {
            current: 15_000,
            average: 15_000,
            ratio_bps: 10_000
        }
    );
}

#[test]
fn a_hot_market_is_full_and_a_dead_one_is_empty() {
    assert_eq!(hype(&market_at(150)).total, Some(100));
    assert_eq!(hype(&market_at(1_000)).total, Some(100));
    assert_eq!(hype(&market_at(50)).total, Some(0));
    assert_eq!(hype(&market_at(0)).total, Some(0));
}

#[test]
fn each_measure_has_its_own_scale() {
    // 10 % above usual: 25/30 of the way for SOL, 6/10 for an activity
    let points: Vec<u32> = hype(&market_at(110))
        .parts
        .iter()
        .map(|part| part.points)
        .collect();
    assert_eq!(points, [33, 18, 18]);
}

#[test]
fn a_measure_missing_now_earns_nothing_and_is_said() {
    let mut input = market_at(100);
    input.token_volume.current = None;
    let report = hype(&input);
    assert_eq!(report.total, Some(35));
    assert_eq!(
        outcome(&report, HypeMeasure::TokenVolume),
        HypeOutcome::NotMeasured
    );
}

#[test]
fn nothing_measured_now_is_not_a_zero() {
    let mut input = market_at(100);
    input.sol_price.current = None;
    input.creations.current = None;
    input.token_volume.current = None;
    assert_eq!(hype(&input).total, None);
}

#[test]
fn one_short_history_gives_no_total() {
    for measure in HypeMeasure::ALL {
        let needed = measure.scale().min_history;
        let total = |points: usize, current: Option<u64>| {
            let mut input = market_at(100);
            let series = match measure {
                HypeMeasure::SolPrice => &mut input.sol_price,
                HypeMeasure::Creations => &mut input.creations,
                HypeMeasure::TokenVolume => &mut input.token_volume,
            };
            series.history.truncate(points);
            series.current = current.and(series.current);
            let report = hype(&input);
            (report.total, outcome(&report, measure))
        };
        let short = HypeOutcome::ShortHistory {
            points: needed - 1,
            needed,
        };
        assert_eq!(total(needed - 1, Some(1)), (None, short));
        // still true when the measure is missing now: the history is read first
        assert_eq!(total(needed - 1, None), (None, short));
        assert_eq!(total(needed, Some(1)).0, Some(50));
    }
}

#[test]
fn a_scale_starts_and_ends_where_it_says() {
    for measure in HypeMeasure::ALL {
        let scale = measure.scale();
        let ramp = scale.ratio_bps;
        assert!(ramp.worst < 10_000 && 10_000 < ramp.best, "{measure:?}");
        // against a usual level of 10 000, a value is its own ratio
        let points = |current: u64| {
            let series = series(current, 10_000, 30);
            let input = HypeInput {
                sol_price: series.clone(),
                creations: series.clone(),
                token_volume: series,
            };
            let report = hype(&input);
            let part = report.parts.iter().find(|part| part.measure == measure);
            part.unwrap().points
        };
        assert_eq!(points(ramp.worst), 0);
        assert_eq!(points(ramp.best), scale.weight);
        assert!(points(ramp.best - 1) < scale.weight);
    }
}

#[test]
fn the_largest_numbers_do_not_wrap() {
    let mut input = market_at(100);
    input.sol_price = series(u64::MAX, 1, 30);
    input.creations = series(u64::MAX, u64::MAX, 30);
    let report = hype(&input);
    let ratio = |measure| match outcome(&report, measure) {
        HypeOutcome::Graded {
            ratio_bps, average, ..
        } => (ratio_bps, average),
        other => panic!("{other:?}"),
    };
    assert_eq!(ratio(HypeMeasure::SolPrice), (u64::MAX, 1));
    assert_eq!(ratio(HypeMeasure::Creations), (10_000, u64::MAX));
    assert_eq!(report.total, Some(40 + 15 + 15));
}

#[test]
fn a_history_of_zeros_is_not_a_usual_level() {
    let mut input = market_at(100);
    input.creations = series(1_000, 0, 168);
    let report = hype(&input);
    assert_eq!(report.total, None);
    assert_eq!(
        outcome(&report, HypeMeasure::Creations),
        HypeOutcome::EmptyHistory
    );
    input.creations.current = None;
    assert_eq!(hype(&input).total, None);
}

#[test]
fn small_counts_are_compared_without_rounding_the_average() {
    // average 1.5: rounded to 1, the ratio would be 20 000 instead of 13 333
    let mut input = market_at(100);
    input.creations = Series {
        current: Some(2),
        history: [1, 2].repeat(12),
    };
    let report = hype(&input);
    assert_eq!(
        outcome(&report, HypeMeasure::Creations),
        HypeOutcome::Graded {
            current: 2,
            average: 1,
            ratio_bps: 13_333
        }
    );
}

#[test]
fn a_part_is_a_sentence() {
    let texts = |input: &HypeInput| -> Vec<String> {
        hype(input).parts.iter().map(ToString::to_string).collect()
    };
    assert_eq!(
        texts(&market_at(112)),
        [
            "prix du SOL : 12 % au-dessus de sa moyenne",
            "tokens créés par heure : 12 % au-dessus de sa moyenne",
            "volume moyen d'un token : 12 % au-dessus de sa moyenne",
        ]
    );
    let mut input = market_at(100);
    input.sol_price = series(12_345, 15_000, 30);
    input.creations = series(5, 5, 3);
    input.token_volume.current = None;
    assert_eq!(
        texts(&input),
        [
            "prix du SOL : 17,7 % au-dessous de sa moyenne",
            "tokens créés par heure : historique trop court (3 sur 24)",
            "volume moyen d'un token : non mesuré",
        ]
    );
    input.sol_price = series(15_000, 15_000, 30);
    input.creations = series(5, 0, 24);
    assert_eq!(texts(&input)[0], "prix du SOL : à sa moyenne");
    assert_eq!(
        texts(&input)[1],
        "tokens créés par heure : aucun repère, l'historique est vide"
    );
}

proptest! {
    #[test]
    fn a_hotter_market_never_scores_less(a in 0_u64..400, b in 0_u64..400) {
        let (cold, hot) = (a.min(b), a.max(b));
        prop_assert!(hype(&market_at(cold)).total <= hype(&market_at(hot)).total);
    }

    #[test]
    fn the_unit_of_a_price_changes_nothing(current in 1_u64..1_000_000, usual in 1_u64..1_000_000, factor in 1_u64..1_000_000) {
        let of = |factor: u64| hype(&HypeInput {
            sol_price: series(current * factor, usual * factor, 30),
            ..market_at(100)
        }).total;
        prop_assert_eq!(of(1), of(factor));
    }

    #[test]
    fn any_input_stays_out_of_100(current in any::<u64>(), history in prop::collection::vec(any::<u64>(), 0..40)) {
        let series = Series { current: Some(current), history };
        let input = HypeInput { sol_price: series.clone(), creations: series.clone(), token_volume: series };
        let report = hype(&input);
        prop_assert!(report.total.unwrap_or(0) <= HYPE_WEIGHTS_TOTAL);
        prop_assert!(report.parts.iter().all(|part| part.points <= part.max));
    }
}
