//! Tests of the reputation: what counts, what is left out, and when nothing can be said.

use proptest::prelude::*;

use super::*;
use crate::filters::Status;

fn judged(status: Status) -> PastToken {
    PastToken {
        status: Some(status),
        ..PastToken::default()
    }
}

fn scored(score: u32) -> PastToken {
    PastToken {
        score: Some(score),
        ..judged(Status::EligiblePaper)
    }
}

fn sold(creator_sold_bps: u32) -> PastToken {
    PastToken {
        creator_sold_bps: Some(creator_sold_bps),
        ..PastToken::default()
    }
}

/// The value of a measure and the number of tokens behind it.
fn measured(recent: &[PastToken], measure: ReputationMeasure) -> (Option<u32>, usize) {
    let report = reputation(&CreatorHistory {
        launched: recent.len() as u64,
        recent: recent.to_vec(),
    });
    let part = report.parts.iter().find(|part| part.measure == measure);
    let part = part.unwrap();
    (part.value, part.sample)
}

#[test]
fn the_rejected_share_is_made_on_the_judged_tokens() {
    let tokens = [
        judged(Status::Rejected),
        judged(Status::Rejected),
        judged(Status::Rejected),
        judged(Status::Watched),
        judged(Status::Quarantine), // not enough data: not a judgement
        PastToken::default(),       // never analysed
    ];
    assert_eq!(
        measured(&tokens, ReputationMeasure::Rejected),
        (Some(7_500), 4)
    );
}

#[test]
fn the_average_score_is_made_on_the_scored_tokens() {
    let tokens = [scored(40), scored(60), scored(81), judged(Status::Rejected)];
    // 181 / 3 = 60.33
    assert_eq!(
        measured(&tokens, ReputationMeasure::AverageScore),
        (Some(60), 3)
    );
}

#[test]
fn a_score_of_0_counts() {
    let tokens = [scored(0), scored(0), scored(90)];
    assert_eq!(
        measured(&tokens, ReputationMeasure::AverageScore),
        (Some(30), 3)
    );
}

#[test]
fn an_early_sale_is_above_the_limit() {
    let tokens = [
        sold(EARLY_SALE_BPS),
        sold(EARLY_SALE_BPS + 1),
        sold(10_000),
        sold(0),
        PastToken::default(),
    ];
    assert_eq!(
        measured(&tokens, ReputationMeasure::EarlySales),
        (Some(5_000), 4)
    );
}

#[test]
fn a_clean_past_is_0_and_not_unknown() {
    let tokens = [sold(0), sold(0), sold(0)];
    assert_eq!(
        measured(&tokens, ReputationMeasure::EarlySales),
        (Some(0), 3)
    );
}

#[test]
fn too_few_tokens_give_no_number_but_say_how_many() {
    let tokens = [scored(90), scored(80)];
    for (measure, sample) in [
        (ReputationMeasure::Rejected, 2),
        (ReputationMeasure::AverageScore, 2),
        (ReputationMeasure::EarlySales, 0),
    ] {
        assert_eq!(measured(&tokens, measure), (None, sample));
    }
}

#[test]
fn many_launches_without_any_analysis_say_nothing_but_their_number() {
    let report = reputation(&CreatorHistory {
        launched: 4_000,
        recent: vec![PastToken::default(); MAX_PAST_TOKENS],
    });
    assert_eq!(report.launched, 4_000);
    assert_eq!(report.parts.len(), ReputationMeasure::ALL.len());
    assert!(
        report
            .parts
            .iter()
            .all(|part| part.value.is_none() && part.sample == 0)
    );
}

fn any_token() -> impl Strategy<Value = PastToken> {
    let status = prop_oneof![
        Just(Status::EligiblePaper),
        Just(Status::Watched),
        Just(Status::Quarantine),
        Just(Status::Rejected),
    ];
    (
        prop::option::of(status),
        prop::option::of(0_u32..=100),
        prop::option::of(0_u32..=10_000),
    )
        .prop_map(|(status, score, creator_sold_bps)| PastToken {
            status,
            score,
            creator_sold_bps,
        })
}

proptest! {
    #[test]
    fn a_number_stays_in_its_unit_and_is_there_from_the_third_token(
        recent in prop::collection::vec(any_token(), 0..=MAX_PAST_TOKENS),
    ) {
        let report = reputation(&CreatorHistory { launched: recent.len() as u64, recent });
        for part in report.parts {
            let max = if part.measure == ReputationMeasure::AverageScore { 100 } else { 10_000 };
            prop_assert_eq!(part.value.is_some(), part.sample >= MIN_PAST_TOKENS);
            prop_assert!(part.value.is_none_or(|value| value <= max));
        }
    }
}
