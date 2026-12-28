//! The computation: compare each measure with its own past, then add the points.

use super::config::HypeScale;
use super::report::{HypeInput, HypeMeasure, HypeOutcome, HypePart, HypeReport, Series};
use crate::filters::FULL_BPS;

/// How hot the market is, out of 100, and what each measure says. 50 is a usual market.
pub fn hype(input: &HypeInput) -> HypeReport {
    let parts: Vec<HypePart> = HypeMeasure::ALL
        .iter()
        .map(|&measure| grade(measure, input.of(measure)))
        .collect();
    let is_comparable = !parts.iter().any(|part| {
        matches!(
            part.outcome,
            HypeOutcome::ShortHistory { .. } | HypeOutcome::EmptyHistory
        )
    });
    let is_measured = parts
        .iter()
        .any(|part| part.outcome != HypeOutcome::NotMeasured);
    HypeReport {
        total: (is_comparable && is_measured).then(|| parts.iter().map(|part| part.points).sum()),
        parts,
    }
}

fn grade(measure: HypeMeasure, series: &Series) -> HypePart {
    let scale: HypeScale = measure.scale();
    let outcome = compare(series, scale.min_history);
    let grade_bps = match outcome {
        HypeOutcome::Graded { ratio_bps, .. } => scale.ratio_bps.grade(ratio_bps),
        _ => 0,
    };
    HypePart {
        measure,
        outcome,
        // a weight is at most 100 and a grade at most 10 000: no overflow
        points: scale.weight * grade_bps / FULL_BPS,
        max: scale.weight,
    }
}

/// The history is checked first: without it, the current value says nothing.
fn compare(series: &Series, needed: usize) -> HypeOutcome {
    let points = series.history.len();
    if points < needed {
        return HypeOutcome::ShortHistory { points, needed };
    }
    let sum: u128 = series.history.iter().copied().map(u128::from).sum();
    if sum == 0 {
        return HypeOutcome::EmptyHistory;
    }
    let Some(current) = series.current else {
        return HypeOutcome::NotMeasured;
    };
    // `current × points / sum`: dividing by a rounded average would lose precision on small counts.
    let ratio = u128::from(current)
        .saturating_mul(u128::from(FULL_BPS))
        .saturating_mul(points as u128)
        / sum;
    HypeOutcome::Graded {
        current,
        average: u64::try_from(sum / points as u128).unwrap_or(u64::MAX),
        ratio_bps: u64::try_from(ratio).unwrap_or(u64::MAX),
    }
}
