//! Reads the past tokens of the creators in `tokens` and `tokenassessments`, and writes one document
//! per creator in `creatorreputations`.

use chrono::{DateTime, Utc};
use futures_util::TryStreamExt;
use memecoin_core::{Bps, MAX_PAST_TOKENS, MIN_PAST_TOKENS, PastToken, Status};
use mongodb::bson::{self, Document, doc};
use mongodb::error::Error;
use mongodb::{Collection, Cursor, Database};
use serde::Deserialize;
use tracing::warn;

use super::{ASSESSMENTS_COLLECTION, CREATOR_REPUTATIONS_COLLECTION, TOKENS_COLLECTION};
use crate::models::{CreatorReputationDoc, TokenStatus};
use crate::utils::mongo::date;

#[derive(Debug, Clone)]
pub struct MongoReputationStore {
    assessments: Collection<Document>,
    reputations: Collection<CreatorReputationDoc>,
}

/// The latest tokens of a creator, [`MAX_PAST_TOKENS`] at most.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CreatorPast {
    pub creator: String,
    pub tokens: Vec<PastToken>,
}

#[derive(Deserialize)]
struct CreatorRow {
    #[serde(rename = "_id")]
    creator: String,
    tokens: Vec<TokenRow>,
}

#[derive(Deserialize)]
struct TokenRow {
    /// Absent: no final verdict on this token.
    verdict: Option<VerdictRow>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct VerdictRow {
    status: TokenStatus,
    score: Option<i64>,
    creator_sold_bps: Option<i64>,
}

impl MongoReputationStore {
    pub fn new(database: &Database) -> Self {
        Self {
            assessments: database.collection(ASSESSMENTS_COLLECTION),
            reputations: database.collection(CREATOR_REPUTATIONS_COLLECTION),
        }
    }

    /// The creators of [`MIN_PAST_TOKENS`] tokens or more, one of which got its final verdict after
    /// `since` and up to `now`.
    pub async fn judged_between(
        &self,
        since: DateTime<Utc>,
        now: DateTime<Utc>,
    ) -> Result<Vec<CreatorPast>, Error> {
        let judged = doc! {
            "isFinal": true,
            "evaluatedAt": { "$gt": date(since), "$lte": date(now) },
        };
        let mut rows: Cursor<Document> = self
            .assessments
            .aggregate([
                doc! { "$match": judged },
                doc! { "$lookup": {
                    "from": TOKENS_COLLECTION, "localField": "mint", "foreignField": "mint", "as": "token",
                } },
                doc! { "$unwind": "$token" },
                doc! { "$group": { "_id": "$token.creator" } },
                doc! { "$lookup": {
                    "from": TOKENS_COLLECTION, "localField": "_id", "foreignField": "creator",
                    "pipeline": latest_tokens(), "as": "tokens",
                } },
                doc! { "$match": { format!("tokens.{}", MIN_PAST_TOKENS - 1): { "$exists": true } } },
            ])
            .await?;
        let mut creators: Vec<CreatorPast> = Vec::new();
        while let Some(row) = rows.try_next().await? {
            let creator: String = row.get_str("_id").unwrap_or_default().to_owned();
            // one unreadable document must not stop every other creator, round after round
            match bson::from_document::<CreatorRow>(row) {
                Ok(row) => creators.push(row.into()),
                Err(e) => warn!(creator, error = %e, "past of a creator unreadable: skipped"),
            }
        }
        Ok(creators)
    }

    /// Replaces the reputation computed before for the same creator.
    pub async fn save(&self, reputation: &CreatorReputationDoc) -> Result<(), Error> {
        self.reputations
            .replace_one(doc! { "_id": &reputation.creator }, reputation)
            .upsert(true)
            .await?;
        Ok(())
    }
}

/// The latest tokens of one creator, each with its final verdict if it has one.
fn latest_tokens() -> Vec<Document> {
    let verdict = doc! {
        "_id": 0, "status": 1, "score": "$score.total", "creatorSoldBps": "$measures.creatorSoldBps",
    };
    vec![
        doc! { "$sort": { "createdAt": -1 } },
        doc! { "$limit": MAX_PAST_TOKENS as i64 },
        doc! { "$lookup": {
            "from": ASSESSMENTS_COLLECTION, "localField": "mint", "foreignField": "mint",
            "pipeline": [{ "$match": { "isFinal": true } }, { "$project": verdict }], "as": "verdicts",
        } },
        doc! { "$project": { "_id": 0, "verdict": { "$first": "$verdicts" } } },
    ]
}

impl From<CreatorRow> for CreatorPast {
    fn from(row: CreatorRow) -> Self {
        Self {
            creator: row.creator,
            tokens: row.tokens.into_iter().map(past_token).collect(),
        }
    }
}

fn past_token(row: TokenRow) -> PastToken {
    row.verdict
        .map_or_else(PastToken::default, |verdict| PastToken {
            status: Some(Status::from(verdict.status)),
            score: verdict.score.and_then(|score| u32::try_from(score).ok()),
            creator_sold_bps: verdict
                .creator_sold_bps
                .and_then(|sold| Bps::try_from(sold).ok()),
        })
}
