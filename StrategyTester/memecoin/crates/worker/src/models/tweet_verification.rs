//! Mirror of `memecoin/api/src/modules/tweets/entities/tweet-verification.entity.ts`.
//! The API creates the documents (the requests), the worker only fills in the report.

use memecoin_core::Verdict;
use mongodb::bson::{self, oid::ObjectId};
use serde::Deserialize;

/// What the worker reads of a request.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TweetRequestDoc {
    #[serde(rename = "_id")]
    pub id: ObjectId,
    /// Decimal text: the API checked it, but it is parsed again here.
    pub tweet_id: String,
    pub account: Option<String>,
    pub mint: Option<String>,
    /// Tries since the last request, this one included.
    pub attempts: i64,
    pub last_found_at: Option<bson::DateTime>,
}

/// The strings of `TWEET_VERDICTS` (`api/src/interfaces/memecoin.types.ts`).
pub(crate) fn verdict_name(verdict: Verdict) -> &'static str {
    match verdict {
        Verdict::Authentic => "authentic",
        Verdict::Unverifiable => "unverifiable",
        Verdict::Doubtful => "doubtful",
        Verdict::FakeOrDeleted => "fake_or_deleted",
    }
}
