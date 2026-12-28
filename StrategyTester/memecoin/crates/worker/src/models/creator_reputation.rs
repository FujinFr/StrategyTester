//! Mirror of `memecoin/api/src/modules/tokens/entities/creator-reputation.entity.ts`
//! (`creatorreputations`): what became of the tokens of a creator.

use chrono::{DateTime, Utc};
use memecoin_core::{ReputationMeasure, ReputationPart};
use mongodb::bson;
use serde::{Deserialize, Serialize};

use super::performance::number;
use crate::utils::mongo::date;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatorReputationDoc {
    /// Address of the creator.
    #[serde(rename = "_id")]
    pub creator: String,
    pub computed_at: bson::DateTime,
    pub parts: Vec<ReputationPartDoc>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReputationPartDoc {
    /// `rejected`, `averageScore` or `earlySales`.
    pub measure: String,
    /// In the unit of the measure. `None`: too few tokens; the text says how many.
    pub value: Option<i64>,
    pub sample: i64,
    pub text: String,
}

impl CreatorReputationDoc {
    pub fn new(creator: String, parts: &[ReputationPart], computed_at: DateTime<Utc>) -> Self {
        Self {
            creator,
            computed_at: date(computed_at),
            parts: parts.iter().map(ReputationPartDoc::new).collect(),
        }
    }
}

impl ReputationPartDoc {
    fn new(part: &ReputationPart) -> Self {
        Self {
            measure: measure_name(part.measure).to_owned(),
            value: part.value.map(i64::from),
            sample: number(part.sample),
            text: part.to_string(),
        }
    }
}

fn measure_name(measure: ReputationMeasure) -> &'static str {
    match measure {
        ReputationMeasure::Rejected => "rejected",
        ReputationMeasure::AverageScore => "averageScore",
        ReputationMeasure::EarlySales => "earlySales",
    }
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;
    use memecoin_core::{PastToken, Status, reputation};
    use mongodb::bson::{Bson, doc};

    use super::*;

    #[test]
    fn a_reputation_is_written_as_the_api_reads_it() {
        let rejected = PastToken {
            status: Some(Status::Rejected),
            score: None,
            creator_sold_bps: Some(0),
        };
        let at = Utc.timestamp_opt(1_800_000_000, 0).unwrap();
        let document = CreatorReputationDoc::new("dev".into(), &reputation(&[rejected; 3]), at);
        let expected = doc! {
            "_id": "dev",
            "computedAt": bson::DateTime::from_millis(1_800_000_000_000),
            "parts": [
                { "measure": "rejected", "value": 10_000_i64, "sample": 3_i64,
                  "text": "rejetés par les filtres : 100 % (3 tokens analysés)" },
                { "measure": "averageScore", "value": Bson::Null, "sample": 0_i64,
                  "text": "score moyen : pas assez de recul (0 sur 3 tokens)" },
                { "measure": "earlySales", "value": 0_i64, "sample": 3_i64,
                  "text": "plus de la moitié revendue en quelques minutes : 0 % (3 tokens analysés)" },
            ],
        };
        assert_eq!(bson::to_document(&document).unwrap(), expected);
    }
}
