//! Mirror of `memecoin/api/src/modules/market/entities/market-hype.entity.ts` (`markethypes`): how
//! hot the memecoin market is.

use chrono::{DateTime, Utc};
use memecoin_core::{HypeMeasure, HypeOutcome, HypePart, HypeReport};
use mongodb::bson;
use serde::{Deserialize, Serialize};

use super::performance::number;
use crate::utils::mongo::date;

/// `_id` of the only report.
pub const CURRENT_HYPE: &str = "current";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketHypeDoc {
    #[serde(rename = "_id")]
    pub id: String,
    pub computed_at: bson::DateTime,
    /// Out of 100. `None`: a history is too short, or nothing is measured.
    pub score: Option<i64>,
    pub parts: Vec<HypePartDoc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HypePartDoc {
    /// `solPrice`, `creations` or `tokenVolume`.
    pub measure: String,
    pub points: i64,
    pub max: i64,
    /// 10 000 = as usual. `None`: not compared; the text says why.
    pub ratio_bps: Option<i64>,
    pub text: String,
}

impl MarketHypeDoc {
    pub fn new(report: &HypeReport, computed_at: DateTime<Utc>) -> Self {
        Self {
            id: CURRENT_HYPE.to_owned(),
            computed_at: date(computed_at),
            score: report.total.map(i64::from),
            parts: report.parts.iter().map(HypePartDoc::new).collect(),
        }
    }
}

impl HypePartDoc {
    fn new(part: &HypePart) -> Self {
        Self {
            measure: measure_name(part.measure).to_owned(),
            points: i64::from(part.points),
            max: i64::from(part.max),
            ratio_bps: match part.outcome {
                HypeOutcome::Graded { ratio_bps, .. } => Some(number(ratio_bps)),
                _ => None,
            },
            text: part.to_string(),
        }
    }
}

fn measure_name(measure: HypeMeasure) -> &'static str {
    match measure {
        HypeMeasure::SolPrice => "solPrice",
        HypeMeasure::Creations => "creations",
        HypeMeasure::TokenVolume => "tokenVolume",
    }
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;
    use memecoin_core::{HypeInput, Series, hype};
    use mongodb::bson::{Bson, doc};

    use super::*;

    fn stored(input: &HypeInput) -> bson::Document {
        let at = Utc.timestamp_opt(1_800_000_000, 0).unwrap();
        bson::to_document(&MarketHypeDoc::new(&hype(input), at)).unwrap()
    }

    fn series(current: Option<u64>) -> Series {
        Series {
            current,
            history: vec![100; 30],
        }
    }

    #[test]
    fn a_report_is_written_as_the_api_reads_it() {
        let input = HypeInput {
            sol_price: series(Some(100)),
            creations: series(Some(150)),
            token_volume: series(None),
        };
        let expected = doc! {
            "_id": "current",
            "computedAt": bson::DateTime::from_millis(1_800_000_000_000),
            "score": 50_i64,
            "parts": [
                { "measure": "solPrice", "points": 20_i64, "max": 40_i64, "ratioBps": 10_000_i64,
                  "text": "prix du SOL : à sa moyenne" },
                { "measure": "creations", "points": 30_i64, "max": 30_i64, "ratioBps": 15_000_i64,
                  "text": "tokens créés par heure : 50 % au-dessus de sa moyenne" },
                { "measure": "tokenVolume", "points": 0_i64, "max": 30_i64, "ratioBps": Bson::Null,
                  "text": "volume moyen d'un token : non mesuré" },
            ],
        };
        assert_eq!(stored(&input), expected);
    }

    #[test]
    fn no_score_is_an_explicit_null() {
        assert_eq!(
            stored(&HypeInput::default()).get("score"),
            Some(&Bson::Null)
        );
    }

    #[test]
    fn a_huge_ratio_stays_readable_by_the_api() {
        let input = HypeInput {
            creations: Series {
                current: Some(u64::MAX),
                history: vec![1; 24],
            },
            ..HypeInput::default()
        };
        let parts = stored(&input);
        let creations = parts.get_array("parts").unwrap()[1].as_document().unwrap();
        assert_eq!(creations.get_i64("ratioBps"), Ok(9_007_199_254_740_991));
    }
}
