//! The prices read after the final verdicts (`tokenreturns`), and the one report made of them (`returnreports`).

use chrono::{DateTime, TimeDelta, Utc};
use futures_util::TryStreamExt;
use mongodb::bson::{self, Document, doc};
use mongodb::error::Error;
use mongodb::{Collection, Cursor, Database};
use tracing::warn;

use super::{RETURN_REPORTS_COLLECTION, TOKEN_RETURNS_COLLECTION};
use crate::models::{
    CURRENT_RETURNS, ReturnMeasureDoc, ReturnReportDoc, ReturnRowDoc, TokenReturnDoc,
};
use crate::utils::mongo::date;

/// Verdicts older than this are left out of the report: the filters and the market change.
const REPORT_DAYS: i64 = 7;
/// A price that doubled.
const DOUBLED_BPS: i64 = 10_000;

#[derive(Debug, Clone)]
pub struct MongoReturnStore {
    returns: Collection<TokenReturnDoc>,
    reports: Collection<ReturnReportDoc>,
}

impl MongoReturnStore {
    pub fn new(database: &Database) -> Self {
        Self {
            returns: database.collection(TOKEN_RETURNS_COLLECTION),
            reports: database.collection(RETURN_REPORTS_COLLECTION),
        }
    }

    /// The tokens with a horizon reached, the longest waiting first, `limit` at most.
    pub async fn due(&self, now: DateTime<Utc>, limit: i64) -> Result<Vec<TokenReturnDoc>, Error> {
        let mut found: Cursor<Document> = self
            .returns
            .clone_with_type::<Document>()
            .find(doc! { "nextDueAt": { "$lte": date(now) } })
            .sort(doc! { "nextDueAt": 1 })
            .limit(limit)
            .await?;
        let mut due: Vec<TokenReturnDoc> = Vec::new();
        while let Some(token) = found.try_next().await? {
            let mint: String = token.get_str("mint").unwrap_or_default().to_owned();
            // one unreadable document must not stop every other token, round after round
            match bson::from_document(token) {
                Ok(token) => due.push(token),
                Err(e) => warn!(mint, error = %e, "followed token unreadable: skipped"),
            }
        }
        Ok(due)
    }

    /// Adds what was found at the horizons just reached. `false`, and nothing written, when the measures are not
    /// those `token` was read with any more.
    pub async fn add(
        &self,
        token: &TokenReturnDoc,
        measures: &[ReturnMeasureDoc],
        next_due_at: Option<bson::DateTime>,
    ) -> Result<bool, Error> {
        let known: i64 = i64::try_from(token.measures.len()).unwrap_or(i64::MAX);
        let mut change = doc! { "$push": { "measures": { "$each": bson::to_bson(measures)? } } };
        match next_due_at {
            Some(at) => change.insert("$set", doc! { "nextDueAt": at }),
            None => change.insert("$unset", doc! { "nextDueAt": "" }),
        };
        let written = self
            .returns
            .update_one(
                doc! { "mint": &token.mint, "measures": { "$size": known } },
                change,
            )
            .await?;
        Ok(written.matched_count == 1)
    }

    /// Counts the last [`REPORT_DAYS`] days again and replaces the report.
    pub async fn refresh(&self, now: DateTime<Utc>) -> Result<ReturnReportDoc, Error> {
        let since: bson::DateTime = date(now - TimeDelta::days(REPORT_DAYS));
        let report = ReturnReportDoc {
            id: CURRENT_RETURNS.to_owned(),
            computed_at: date(now),
            since,
            rows: self.rows(since).await?,
        };
        self.reports
            .replace_one(doc! { "_id": CURRENT_RETURNS }, &report)
            .upsert(true)
            .await?;
        Ok(report)
    }

    async fn rows(&self, since: bson::DateTime) -> Result<Vec<ReturnRowDoc>, Error> {
        let bps = "$measures.returnBps";
        self.returns
            .aggregate([
                doc! { "$match": { "startedAt": { "$gt": since } } },
                doc! { "$unwind": "$measures" },
                doc! { "$group": {
                    "_id": { "status": "$status", "horizonSecs": "$measures.horizonSecs" },
                    "measured": count_if(has_outcome("measured")),
                    "graduated": count_if(has_outcome("graduated")),
                    "missing": count_if(has_outcome("missing")),
                    // null, the value of what was not measured, is below every number
                    "rose": count_if(doc! { "$gt": [bps, 0] }),
                    "doubled": count_if(doc! { "$gte": [bps, DOUBLED_BPS] }),
                    // leaves out what is not a number; null when nothing is left
                    "median": { "$median": { "input": bps, "method": "approximate" } },
                } },
                doc! { "$sort": { "_id.status": 1, "_id.horizonSecs": 1 } },
                doc! { "$project": {
                    "_id": 0,
                    "status": "$_id.status",
                    "horizonSecs": "$_id.horizonSecs",
                    "measured": 1, "graduated": 1, "missing": 1, "rose": 1, "doubled": 1,
                    "medianReturnBps": { "$toLong": { "$floor": "$median" } },
                } },
            ])
            .with_type::<ReturnRowDoc>()
            .await?
            .try_collect()
            .await
    }
}

fn has_outcome(outcome: &str) -> Document {
    doc! { "$eq": ["$measures.outcome", outcome] }
}

fn count_if(condition: Document) -> Document {
    doc! { "$sum": { "$cond": [condition, 1_i64, 0_i64] } }
}
