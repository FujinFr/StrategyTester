//! What a reputation is computed from, and what it says.

use crate::filters::{Bps, Status};

/// Tokens a measure needs before it means anything. A hypothesis, like [`EARLY_SALE_BPS`].
pub const MIN_PAST_TOKENS: usize = 3;

/// Most tokens looked at, the latest ones: some creators launch thousands of them.
pub const MAX_PAST_TOKENS: usize = 100;

/// A creator who sold more than this share of their tokens before the end of the analysis (about 3
/// minutes) sold early. Same level as the default filter.
pub const EARLY_SALE_BPS: Bps = 5_000;

/// What is known of a token once its analysis is over. `None`: not measured, never 0.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct PastToken {
    /// Last verdict of the filters. `None`: never analysed to the end.
    pub status: Option<Status>,
    /// Out of 100. `None`: the filters stopped it, or it was not analysed.
    pub score: Option<u32>,
    /// Share of their own tokens the creator had sold.
    pub creator_sold_bps: Option<Bps>,
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct CreatorHistory {
    /// Every token of the creator the database knows.
    pub launched: u64,
    /// The latest ones, [`MAX_PAST_TOKENS`] at most. The order does not matter.
    pub recent: Vec<PastToken>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReputationMeasure {
    /// Share of the judged tokens that were rejected, in bps. A quarantine is a lack of data, not a
    /// judgement: left out.
    Rejected,
    /// Average score of the scored tokens, out of 100. The rejected ones have none: read it with
    /// [`ReputationMeasure::Rejected`].
    AverageScore,
    /// Share of the tokens the creator sold early, in bps (see [`EARLY_SALE_BPS`]).
    EarlySales,
}

impl ReputationMeasure {
    pub const ALL: [ReputationMeasure; 3] = [
        ReputationMeasure::Rejected,
        ReputationMeasure::AverageScore,
        ReputationMeasure::EarlySales,
    ];
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ReputationPart {
    pub measure: ReputationMeasure,
    /// In the unit of the measure, cut to an integer. `None`: under [`MIN_PAST_TOKENS`] tokens.
    pub value: Option<u32>,
    /// Tokens the measure is known for.
    pub sample: usize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Reputation {
    pub launched: u64,
    /// One per measure, in the order of [`ReputationMeasure::ALL`].
    pub parts: Vec<ReputationPart>,
}
