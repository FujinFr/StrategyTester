//! The X account each token names, kept on the token itself (`tokens.xAccount`).

use chrono::{DateTime, Utc};
use futures_util::TryStreamExt;
use memecoin_core::Handle;
use mongodb::bson::{Document, doc};
use mongodb::error::Error;
use mongodb::{Collection, Database};
use serde::Deserialize;

use super::TOKENS_COLLECTION;
use crate::utils::mongo::date;

#[derive(Debug, Clone)]
pub struct MongoXAccountStore {
    tokens: Collection<Document>,
}

/// A token whose metadata were not read yet.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UnreadToken {
    pub mint: String,
    pub metadata_cid: String,
}

impl MongoXAccountStore {
    pub fn new(database: &Database) -> Self {
        Self {
            tokens: database.collection(TOKENS_COLLECTION),
        }
    }

    /// The tokens created after `since` and up to `until` whose account is not known, latest first.
    pub async fn unread_between(
        &self,
        since: DateTime<Utc>,
        until: DateTime<Utc>,
        limit: i64,
    ) -> Result<Vec<UnreadToken>, Error> {
        let unread = doc! {
            "createdAt": { "$gt": date(since), "$lte": date(until) },
            "metadataCid": { "$type": "string" },
            "xAccount": { "$exists": false },
        };
        self.tokens
            .clone_with_type::<UnreadToken>()
            .find(unread)
            .projection(doc! { "_id": 0, "mint": 1, "metadataCid": 1 })
            .sort(doc! { "createdAt": -1 })
            .limit(limit)
            .await?
            .try_collect()
            .await
    }

    /// `None`: the metadata name nobody, never read again. In lower case: X ignores the case, the
    /// count of the tokens naming an account must too.
    pub async fn save(&self, mint: &str, account: Option<&Handle>) -> Result<(), Error> {
        let account: Option<String> = account.map(|handle| handle.as_str().to_ascii_lowercase());
        self.tokens
            .update_one(
                doc! { "mint": mint },
                doc! { "$set": { "xAccount": account } },
            )
            .await?;
        Ok(())
    }
}
