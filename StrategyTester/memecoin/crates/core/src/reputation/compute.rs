//! The computation: for each measure, keep the tokens it is known for, then average them.

use super::report::{
    CreatorHistory, EARLY_SALE_BPS, MIN_PAST_TOKENS, PastToken, Reputation, ReputationMeasure,
    ReputationPart,
};
use crate::filters::{FULL_BPS, Status};

/// What the past tokens of a creator say of them.
pub fn reputation(history: &CreatorHistory) -> Reputation {
    Reputation {
        launched: history.launched,
        parts: ReputationMeasure::ALL
            .iter()
            .map(|&measure| summarize(measure, &history.recent))
            .collect(),
    }
}

fn summarize(measure: ReputationMeasure, tokens: &[PastToken]) -> ReputationPart {
    let values: Vec<u32> = tokens
        .iter()
        .filter_map(|token| value_of(measure, token))
        .collect();
    ReputationPart {
        measure,
        value: average(&values),
        sample: values.len(),
    }
}

/// What one token brings to the average. A share is the average of "all" (yes) and 0 (no).
fn value_of(measure: ReputationMeasure, token: &PastToken) -> Option<u32> {
    match measure {
        ReputationMeasure::Rejected => match token.status? {
            Status::Quarantine => None,
            status => Some(all_if(status == Status::Rejected)),
        },
        ReputationMeasure::AverageScore => token.score,
        ReputationMeasure::EarlySales => token
            .creator_sold_bps
            .map(|sold| all_if(sold > EARLY_SALE_BPS)),
    }
}

fn all_if(yes: bool) -> u32 {
    if yes { FULL_BPS } else { 0 }
}

fn average(values: &[u32]) -> Option<u32> {
    if values.len() < MIN_PAST_TOKENS {
        return None;
    }
    let sum: u64 = values.iter().copied().map(u64::from).sum();
    // an average never exceeds its largest value: it fits
    u32::try_from(sum / values.len() as u64).ok()
}
