//! Reputation of a token's creator: what became of the tokens they already launched. A pure summary, no
//! I/O, integers only.
//!
//! ```text
//!                       ┌─ judged by the filters ─► share rejected
//!  past tokens (≤ 100) ─┼─ scored ───────────────► average score
//!                       └─ creator's sales read ─► share sold early
//! ```
//!
//! Each measure is made on the tokens it is known for, and says how many: a token nobody analysed counts
//! neither for nor against its creator. Under [`MIN_PAST_TOKENS`] of them, no number is given. There is no
//! overall grade, and nothing here enters the score of a token: no weight has been validated on real data.

mod compute;
mod report;

#[cfg(test)]
mod tests;

pub use compute::reputation;
pub use report::{
    CreatorHistory, EARLY_SALE_BPS, MAX_PAST_TOKENS, MIN_PAST_TOKENS, PastToken, Reputation,
    ReputationMeasure, ReputationPart,
};
