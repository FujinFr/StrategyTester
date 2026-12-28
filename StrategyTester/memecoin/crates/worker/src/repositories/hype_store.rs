//! Counts what the hype compares in `tokens` and `tokenassessments`, and writes the one report of
//! `markethypes`. MongoDB does the grouping: a week holds far too many tokens to be read one by one.

use chrono::{DateTime, TimeDelta, Utc};
use futures_util::TryStreamExt;
use mongodb::bson::{self, Bson, Document, doc};
use mongodb::error::Error;
use mongodb::{Collection, Cursor, Database};
use serde::Deserialize;

use super::{ASSESSMENTS_COLLECTION, MARKET_HYPES_COLLECTION, TOKENS_COLLECTION};
use crate::models::{CURRENT_HYPE, MarketHypeDoc};
use crate::services::{Aged, HISTORY_HOURS, SLOT_MINUTES};
use crate::utils::mongo::date;

const MINUTE_MS: i64 = 60_000;

#[derive(Debug, Clone)]
pub struct MongoHypeStore {
    tokens: Collection<Document>,
    assessments: Collection<Document>,
    reports: Collection<MarketHypeDoc>,
}

/// One group of an aggregation.
#[derive(Deserialize)]
struct Group {
    #[serde(rename = "_id")]
    age: i64,
    value: i64,
}

impl MongoHypeStore {
    pub fn new(database: &Database) -> Self {
        Self {
            tokens: database.collection(TOKENS_COLLECTION),
            assessments: database.collection(ASSESSMENTS_COLLECTION),
            reports: database.collection(MARKET_HYPES_COLLECTION),
        }
    }

    /// Tokens created per slot of [`SLOT_MINUTES`], over the last hour and the history.
    pub async fn creations(&self, now: DateTime<Utc>) -> Result<Vec<Aged>, Error> {
        let filter = doc! { "createdAt": history(now) };
        let count = doc! { "$sum": 1_i64 };
        let slot: i64 = i64::from(SLOT_MINUTES) * MINUTE_MS;
        grouped(&self.tokens, filter, age("$createdAt", now, slot), count).await
    }

    /// Average volume of a token at its last verdict, per hour, in lamports. An hour without any
    /// measured token is absent.
    pub async fn volumes(&self, now: DateTime<Utc>) -> Result<Vec<Aged>, Error> {
        let filter = doc! {
            "isFinal": true,
            "evaluatedAt": history(now),
            "measures.volumeLamports": { "$ne": Bson::Null },
        };
        let average = doc! { "$avg": "$measures.volumeLamports" };
        let hour: i64 = 60 * MINUTE_MS;
        let hours = age("$evaluatedAt", now, hour);
        grouped(&self.assessments, filter, hours, average).await
    }

    pub async fn save(&self, report: &MarketHypeDoc) -> Result<(), Error> {
        self.reports
            .replace_one(doc! { "_id": CURRENT_HYPE }, report)
            .upsert(true)
            .await?;
        Ok(())
    }
}

/// The last hour and the [`HISTORY_HOURS`] before it.
fn history(now: DateTime<Utc>) -> Document {
    let since: DateTime<Utc> = now - TimeDelta::hours(i64::from(HISTORY_HOURS) + 1);
    doc! { "$gt": date(since), "$lte": date(now) }
}

/// How many whole `step_ms` ago the date was.
fn age(field: &str, now: DateTime<Utc>, step_ms: i64) -> Document {
    let elapsed = doc! { "$subtract": [date(now), field] };
    doc! { "$toLong": { "$floor": { "$divide": [elapsed, step_ms] } } }
}

async fn grouped(
    collection: &Collection<Document>,
    filter: Document,
    age: Document,
    value: Document,
) -> Result<Vec<Aged>, Error> {
    let mut groups: Cursor<Document> = collection
        .aggregate([
            doc! { "$match": filter },
            doc! { "$group": { "_id": age, "value": value } },
            // an average is a decimal: cut to an integer
            doc! { "$set": { "value": { "$toLong": "$value" } } },
        ])
        .await?;
    let mut values: Vec<Aged> = Vec::new();
    while let Some(document) = groups.try_next().await? {
        values.push(bson::from_document::<Group>(document)?.into());
    }
    Ok(values)
}

impl From<Group> for Aged {
    /// Neither is negative: dates are at most `now`, amounts and counts are positive.
    fn from(group: Group) -> Self {
        Self {
            age: u32::try_from(group.age).unwrap_or(u32::MAX),
            value: u64::try_from(group.value).unwrap_or(0),
        }
    }
}
