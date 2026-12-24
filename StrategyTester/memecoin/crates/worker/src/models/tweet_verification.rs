//! Mirror of `memecoin/api/src/modules/tweets/entities/tweet-verification.entity.ts`.
//! The API creates the documents (the requests) and the worker fills in the report. The worker also asks
//! for the tweets linked by the tokens the watched wallets buy.

use chrono::{DateTime, Utc};
use memecoin_core::{TweetRef, Verdict};
use mongodb::bson::{self, Bson, Document, doc, oid::ObjectId};
use serde::Deserialize;

use crate::utils::mongo::date;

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
    pub requested_at: bson::DateTime,
}

/// A request as `TweetsRepository.insert` (API) writes it: same key, same defaults.
pub(crate) fn new_request(tweet: &TweetRef, mint: &str, now: DateTime<Utc>) -> Document {
    let account: Option<String> = tweet
        .handle
        .as_ref()
        .map(|handle| handle.as_str().to_ascii_lowercase());
    doc! {
        "tweetId": tweet.id.to_string(), "account": account, "mint": mint, "status": "pending",
        "requestedAt": date(now), "nextAttemptAt": date(now), "attempts": 0_i32, "verdict": Bson::Null,
        "reasons": [], "author": Bson::Null, "postedAt": Bson::Null, "checkedAt": Bson::Null,
        "lastFoundAt": Bson::Null, "recheckAt": Bson::Null, "__v": 0_i32,
    }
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
