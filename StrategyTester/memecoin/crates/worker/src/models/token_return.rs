//! Mirror of `memecoin/api/src/modules/market/entities/token-return.entity.ts` (`tokenreturns`): the price of a token
//! after its final verdict.

use chrono::{DateTime, Utc};
use memecoin_core::CurveState;
use mongodb::bson::{self, Decimal128};
use serde::{Deserialize, Serialize};

use super::curve_snapshot::{decimal128_to_u64, u64_to_decimal128};
use super::paper::{date_from_secs, secs_from_date};
use super::token::TokenStatus;
use crate::services::{Followed, HORIZONS, Outcome, PriceStart};
use crate::utils::mongo::date;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenReturnDoc {
    pub mint: String,
    pub curve: String,
    pub status: TokenStatus,
    /// Instant of the final verdict.
    pub started_at: bson::DateTime,
    pub virtual_sol_reserves: Decimal128,
    pub virtual_token_reserves: Decimal128,
    /// In the order of [`HORIZONS`]: as many as were reached.
    pub measures: Vec<ReturnMeasureDoc>,
    /// When the next horizon is reached; absent after the last one.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub next_due_at: Option<bson::DateTime>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReturnMeasureDoc {
    pub horizon_secs: i64,
    pub outcome: ReturnOutcome,
    /// `None` unless `measured`.
    pub return_bps: Option<i64>,
    /// When this was concluded: for a measure, when the curve was read.
    pub at: bson::DateTime,
}

/// Mirror of `RETURN_OUTCOMES` (`api/src/interfaces/memecoin.types.ts`).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ReturnOutcome {
    Measured,
    Graduated,
    Missing,
}

impl TokenReturnDoc {
    pub fn new(start: &PriceStart) -> Self {
        let followed = Followed {
            started_at: start.at,
            start: start.state,
            outcomes: Vec::new(),
        };
        Self {
            mint: start.mint.clone(),
            curve: start.curve.clone(),
            status: start.status.into(),
            started_at: date_from_secs(start.at),
            virtual_sol_reserves: u64_to_decimal128(start.state.virtual_sol_reserves),
            virtual_token_reserves: u64_to_decimal128(start.state.virtual_token_reserves),
            measures: Vec::new(),
            next_due_at: followed.next_due().map(date_from_secs),
        }
    }

    /// A reserve or a date that cannot be read gives a start without a price: its returns are missing.
    pub fn followed(&self) -> Followed {
        Followed {
            started_at: secs_from_date(self.started_at).unwrap_or(0),
            start: CurveState {
                virtual_sol_reserves: decimal128_to_u64(self.virtual_sol_reserves).unwrap_or(0),
                virtual_token_reserves: decimal128_to_u64(self.virtual_token_reserves).unwrap_or(0),
                real_sol_reserves: 0,
                real_token_reserves: 0,
                complete: false,
            },
            outcomes: self
                .measures
                .iter()
                .map(ReturnMeasureDoc::outcome)
                .collect(),
        }
    }
}

impl ReturnMeasureDoc {
    /// The outcomes of `followed` after the `known` first ones, which are stored already.
    pub fn new_ones(followed: &Followed, known: usize, at: DateTime<Utc>) -> Vec<Self> {
        let reached = HORIZONS.iter().zip(&followed.outcomes).skip(known);
        reached
            .map(|(horizon, outcome)| {
                let (outcome, return_bps) = match outcome {
                    Outcome::Measured(bps) => (ReturnOutcome::Measured, Some(*bps)),
                    Outcome::Graduated => (ReturnOutcome::Graduated, None),
                    Outcome::Missing => (ReturnOutcome::Missing, None),
                };
                Self {
                    horizon_secs: i64::try_from(horizon.secs).unwrap_or(i64::MAX),
                    outcome,
                    return_bps,
                    at: date(at),
                }
            })
            .collect()
    }

    fn outcome(&self) -> Outcome {
        match (self.outcome, self.return_bps) {
            (ReturnOutcome::Measured, Some(bps)) => Outcome::Measured(bps),
            (ReturnOutcome::Graduated, _) => Outcome::Graduated,
            (ReturnOutcome::Measured | ReturnOutcome::Missing, _) => Outcome::Missing,
        }
    }
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;
    use memecoin_core::Status;
    use mongodb::bson::{Bson, doc};

    use super::*;

    fn start() -> PriceStart {
        PriceStart {
            mint: "M".into(),
            curve: "C".into(),
            status: Status::EligiblePaper,
            at: 1_800_000_000,
            state: CurveState {
                virtual_sol_reserves: u64::MAX,
                virtual_token_reserves: 7,
                real_sol_reserves: 1,
                real_token_reserves: 1,
                complete: false,
            },
        }
    }

    #[test]
    fn a_start_is_written_as_the_api_declares_it() {
        let stored = bson::to_document(&TokenReturnDoc::new(&start())).unwrap();
        let expected = doc! {
            "mint": "M", "curve": "C", "status": "paper_eligible",
            "startedAt": bson::DateTime::from_millis(1_800_000_000_000),
            "virtualSolReserves": u64_to_decimal128(u64::MAX),
            "virtualTokenReserves": u64_to_decimal128(7),
            "measures": [],
            "nextDueAt": bson::DateTime::from_millis(1_800_000_060_000),
        };
        assert_eq!(stored, expected);
    }

    #[test]
    fn outcomes_survive_the_database_and_only_the_new_ones_are_added() {
        let mut doc = TokenReturnDoc::new(&start());
        let mut followed = doc.followed();
        assert_eq!(followed.started_at, 1_800_000_000);
        assert_eq!(followed.start.virtual_sol_reserves, u64::MAX);
        followed.outcomes = vec![Outcome::Measured(-12), Outcome::Missing, Outcome::Graduated];
        let at = Utc.timestamp_opt(1_800_003_600, 0).unwrap();
        doc.measures = ReturnMeasureDoc::new_ones(&followed, 0, at);
        assert_eq!(doc.followed(), followed);
        let last = ReturnMeasureDoc::new_ones(&followed, 2, at);
        assert_eq!(
            bson::to_bson(&last).unwrap(),
            Bson::Array(vec![Bson::Document(doc! {
                "horizonSecs": 3_600_i64, "outcome": "graduated", "returnBps": Bson::Null, "at": date(at),
            })])
        );
    }
}
