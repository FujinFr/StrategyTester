//! The tweet verifications to do, and their reports.

use std::future::Future;
use std::time::Duration;

use chrono::{DateTime, Utc};
use memecoin_core::{Handle, TweetRef, TweetReport};
use mongodb::bson::{self, Bson, Document, doc};
use mongodb::error::Error;
use mongodb::options::ReturnDocument;
use mongodb::{Collection, Database};
use serde::Deserialize;
use tracing::info;

use super::{TOKENS_COLLECTION, TWEET_VERIFICATIONS_COLLECTION};
use crate::models::{TweetRequestDoc, new_request, verdict_name};
use crate::utils::mongo::{date, is_duplicate_key};

/// How long a taken request stays hidden. Longer than one check: if the worker dies meanwhile, the request comes back.
pub const LEASE: Duration = Duration::from_secs(60);

/// What the checks need to know about a stored token.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenIdentity {
    pub symbol: String,
    pub created_at: bson::DateTime,
    /// Absent from the tokens stored before 2026-12-23.
    pub metadata_cid: Option<String>,
}

/// The result of one try.
#[derive(Debug, Clone, PartialEq)]
pub struct CheckedTweet {
    pub report: TweetReport,
    /// Real author, when X gave it: the tweet exists.
    pub author: Option<Handle>,
    pub posted_at: Option<DateTime<Utc>>,
    pub checked_at: DateTime<Utc>,
    /// `false` when X was silent about a tweet it had confirmed before: the former report stays.
    pub replaces_former: bool,
    pub next: NextCheck,
}

/// What follows a try.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NextCheck {
    /// Someone gave no answer: the same request, again.
    Retry(DateTime<Utc>),
    /// Answered. Later, is the tweet still there?
    Recheck(DateTime<Utc>),
    Never,
}

/// What the verification loop needs from the database. A trait, so the loop is tested without one.
pub trait TweetStorage {
    /// Takes the oldest due request, else the oldest due recheck; hidden from the next call for [`LEASE`].
    fn take_due(
        &self,
        now: DateTime<Utc>,
    ) -> impl Future<Output = Result<Option<TweetRequestDoc>, Error>> + Send;

    /// `None` for a token that is not stored.
    fn token(
        &self,
        mint: &str,
    ) -> impl Future<Output = Result<Option<TokenIdentity>, Error>> + Send;

    /// Writes the report of a request taken by [`TweetStorage::take_due`].
    fn save(
        &self,
        request: &TweetRequestDoc,
        checked: &CheckedTweet,
    ) -> impl Future<Output = Result<(), Error>> + Send;

    /// Asks for the check of a tweet linked by a token; nothing when it was asked already.
    fn request(
        &self,
        tweet: &TweetRef,
        mint: &str,
        now: DateTime<Utc>,
    ) -> impl Future<Output = Result<(), Error>> + Send;
}

#[derive(Debug, Clone)]
pub struct MongoTweetStore {
    verifications: Collection<TweetRequestDoc>,
    tokens: Collection<TokenIdentity>,
}

impl MongoTweetStore {
    pub fn new(database: &Database) -> Self {
        Self {
            verifications: database.collection(TWEET_VERIFICATIONS_COLLECTION),
            tokens: database.collection(TOKENS_COLLECTION),
        }
    }

    async fn take(
        &self,
        due: Document,
        taken: Document,
        oldest_first: Document,
    ) -> Result<Option<TweetRequestDoc>, Error> {
        self.verifications
            .find_one_and_update(due, taken)
            .sort(oldest_first)
            .return_document(ReturnDocument::After)
            .await
    }
}

impl TweetStorage for MongoTweetStore {
    async fn take_due(&self, now: DateTime<Utc>) -> Result<Option<TweetRequestDoc>, Error> {
        let due = doc! { "status": "pending", "nextAttemptAt": { "$lte": date(now) } };
        let taken =
            doc! { "$set": { "nextAttemptAt": date(now + LEASE) }, "$inc": { "attempts": 1 } };
        let request = self.take(due, taken, doc! { "nextAttemptAt": 1 }).await?;
        if request.is_some() {
            return Ok(request);
        }
        let due = doc! { "status": "done", "recheckAt": { "$lte": date(now) } };
        let taken = doc! { "$set": {
            "status": "pending", "attempts": 1, "nextAttemptAt": date(now + LEASE), "recheckAt": Bson::Null,
        } };
        self.take(due, taken, doc! { "recheckAt": 1 }).await
    }

    async fn token(&self, mint: &str) -> Result<Option<TokenIdentity>, Error> {
        self.tokens
            .find_one(doc! { "mint": mint })
            .projection(doc! { "symbol": 1, "createdAt": 1, "metadataCid": 1 })
            .await
    }

    async fn save(&self, request: &TweetRequestDoc, checked: &CheckedTweet) -> Result<(), Error> {
        // Still the try that was taken: after its lease another one may have answered already.
        let same_try =
            doc! { "_id": request.id, "status": "pending", "attempts": request.attempts };
        let mut report: Document = if checked.replaces_former {
            report_fields(checked)
        } else {
            Document::new()
        };
        report.extend(match checked.next {
            NextCheck::Retry(at) => doc! { "nextAttemptAt": date(at) },
            NextCheck::Recheck(at) => doc! { "status": "done", "recheckAt": date(at) },
            NextCheck::Never => doc! { "status": "done", "recheckAt": Bson::Null },
        });
        let written = self
            .verifications
            .update_one(same_try, doc! { "$set": report })
            .await?;
        if written.matched_count == 0 {
            info!(id = %request.id, attempt = request.attempts, "late report dropped: a newer try owns the request");
        }
        Ok(())
    }

    async fn request(&self, tweet: &TweetRef, mint: &str, now: DateTime<Utc>) -> Result<(), Error> {
        let requests: Collection<Document> = self.verifications.clone_with_type();
        match requests.insert_one(new_request(tweet, mint, now)).await {
            Err(e) if !is_duplicate_key(&e) => Err(e),
            _ => Ok(()),
        }
    }
}

fn report_fields(checked: &CheckedTweet) -> Document {
    let reasons: Vec<String> = checked
        .report
        .findings
        .iter()
        .map(ToString::to_string)
        .collect();
    let mut report = doc! {
        "verdict": verdict_name(checked.report.verdict),
        "reasons": reasons,
        "postedAt": checked.posted_at.map_or(Bson::Null, |at| date(at).into()),
        "checkedAt": date(checked.checked_at),
    };
    if let Some(author) = &checked.author {
        report.insert("author", author.as_str());
        report.insert("lastFoundAt", date(checked.checked_at));
    }
    report
}
