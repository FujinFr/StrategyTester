//! Start-up check of the index the ingestion relies on. The worker never CREATES an index (the
//! API's `syncIndexes` owns the schema); it only refuses to run without the safety net.
//!
//! Why: the upsert by `mint` is idempotent for sequential events, but two racing upserts on a
//! collection WITHOUT a unique index can both insert. The unique index on `tokens.mint` is what
//! turns that race into a harmless duplicate-key error (see `MongoTokenSink::record`).

use futures_util::TryStreamExt;
use mongodb::bson::{Bson, Document};
use mongodb::error::ErrorKind;
use mongodb::{Cursor, Database, IndexModel};

/// Name of the collection Mongoose gives the `Token` model (lower-cased, pluralised).
pub(crate) const TOKENS_COLLECTION: &str = "tokens";
/// Name of the collection Mongoose gives the `CurveSnapshot` model.
pub(crate) const SNAPSHOTS_COLLECTION: &str = "curvesnapshots";
/// Name of the collection Mongoose gives the `PaperPosition` model.
pub(crate) const PAPER_POSITIONS_COLLECTION: &str = "paperpositions";
/// Name of the collection Mongoose gives the `PaperTrade` model.
pub(crate) const PAPER_TRADES_COLLECTION: &str = "papertrades";
/// Name of the collection Mongoose gives the `PaperPerformance` model.
pub(crate) const PAPER_PERFORMANCES_COLLECTION: &str = "paperperformances";
/// Name of the collection Mongoose gives the `TweetVerification` model.
pub(crate) const TWEET_VERIFICATIONS_COLLECTION: &str = "tweetverifications";
/// Name of the collection Mongoose gives the `TokenAssessment` model.
pub(crate) const ASSESSMENTS_COLLECTION: &str = "tokenassessments";
/// Name of the collection Mongoose gives the `Job` model.
pub(crate) const JOBS_COLLECTION: &str = "jobs";
/// Name of the collection Mongoose gives the `WatchedWallet` model.
pub(crate) const WATCHED_WALLETS_COLLECTION: &str = "watchedwallets";
/// Name of the collection Mongoose gives the `WalletTrade` model.
pub(crate) const WALLET_TRADES_COLLECTION: &str = "wallettrades";
/// Name of the collection Mongoose gives the `MarketHype` model.
pub(crate) const MARKET_HYPES_COLLECTION: &str = "markethypes";
/// Name of the collection Mongoose gives the `CreatorReputation` model.
pub(crate) const CREATOR_REPUTATIONS_COLLECTION: &str = "creatorreputations";
/// Name of the collection Mongoose gives the `TokenReturn` model.
pub(crate) const TOKEN_RETURNS_COLLECTION: &str = "tokenreturns";
/// Name of the collection Mongoose gives the `ReturnReport` model.
pub(crate) const RETURN_REPORTS_COLLECTION: &str = "returnreports";
/// MongoDB's "namespace not found" code: `listIndexes` on a collection that does not exist yet.
const NAMESPACE_NOT_FOUND: i32 = 26;

/// `true` when `tokens` has a unique index on `mint` alone. A missing collection means the API
/// never started, so no index either: `false`, not an error.
pub async fn unique_mint_index_exists(database: &Database) -> Result<bool, mongodb::error::Error> {
    unique_index_exists(database, TOKENS_COLLECTION, &["mint"]).await
}

/// `true` when `curvesnapshots` has a unique index on `token, capturedAt` (in that order): it is
/// what makes a re-written snapshot a harmless duplicate-key error. Missing collection = `false`.
pub async fn unique_snapshot_index_exists(
    database: &Database,
) -> Result<bool, mongodb::error::Error> {
    unique_index_exists(database, SNAPSHOTS_COLLECTION, &["token", "capturedAt"]).await
}

/// `true` when `tokenassessments` has a unique index on `mint` alone: one verdict per token.
pub async fn unique_assessment_index_exists(
    database: &Database,
) -> Result<bool, mongodb::error::Error> {
    unique_index_exists(database, ASSESSMENTS_COLLECTION, &["mint"]).await
}

/// `true` when `tokenreturns` has a unique index on `mint` alone: a token is followed once.
pub async fn unique_return_index_exists(
    database: &Database,
) -> Result<bool, mongodb::error::Error> {
    unique_index_exists(database, TOKEN_RETURNS_COLLECTION, &["mint"]).await
}

/// `true` when both paper collections have the unique index that makes saving a position twice
/// harmless: `paperpositions.{mint, signalAt}` and `papertrades.{positionId, side}`.
pub async fn unique_paper_indexes_exist(
    database: &Database,
) -> Result<bool, mongodb::error::Error> {
    Ok(
        unique_index_exists(database, PAPER_POSITIONS_COLLECTION, &["mint", "signalAt"]).await?
            && unique_index_exists(database, PAPER_TRADES_COLLECTION, &["positionId", "side"])
                .await?,
    )
}

/// `true` when `tweetverifications` has a unique index on `tweetId, account, mint`: a tweet asked by the
/// API and by the worker is checked once.
pub async fn unique_tweet_request_index_exists(
    database: &Database,
) -> Result<bool, mongodb::error::Error> {
    let key = ["tweetId", "account", "mint"];
    unique_index_exists(database, TWEET_VERIFICATIONS_COLLECTION, &key).await
}

/// `true` when `wallettrades` has a unique index on `signature, wallet`: an event processed twice
/// gives one trade.
pub async fn unique_wallet_trade_index_exists(
    database: &Database,
) -> Result<bool, mongodb::error::Error> {
    unique_index_exists(database, WALLET_TRADES_COLLECTION, &["signature", "wallet"]).await
}

async fn unique_index_exists(
    database: &Database,
    collection: &str,
    keys: &[&str],
) -> Result<bool, mongodb::error::Error> {
    let listing: Result<Cursor<IndexModel>, mongodb::error::Error> = database
        .collection::<Document>(collection)
        .list_indexes()
        .await;
    let cursor = match listing {
        Ok(cursor) => cursor,
        Err(e) if is_namespace_not_found(&e) => return Ok(false),
        Err(e) => return Err(e),
    };
    match cursor.try_collect::<Vec<IndexModel>>().await {
        Ok(indexes) => Ok(has_unique_index(&indexes, keys)),
        Err(e) if is_namespace_not_found(&e) => Ok(false),
        Err(e) => Err(e),
    }
}

fn is_namespace_not_found(error: &mongodb::error::Error) -> bool {
    matches!(
        error.kind.as_ref(),
        ErrorKind::Command(command) if command.code == NAMESPACE_NOT_FOUND
    )
}

/// Pure part of the check. Some index must be on exactly `keys` (same fields, same order),
/// unique, and not partial (a partial index leaves some documents outside the guarantee).
fn has_unique_index(indexes: &[IndexModel], keys: &[&str]) -> bool {
    indexes.iter().any(|index| {
        let options = index.options.as_ref();
        let unique = options.and_then(|o| o.unique) == Some(true);
        let partial = options.is_some_and(|o| o.partial_filter_expression.is_some());
        unique && !partial && is_ordered_key_list(&index.keys, keys)
    })
}

/// `{ a: 1, b: 1 }` read in order. The direction does not matter for uniqueness, but it must be
/// an ordering (a text or hashed index is a string): `1` or `-1`, which may come back as int32,
/// int64 or double.
fn is_ordered_key_list(keys: &Document, expected: &[&str]) -> bool {
    keys.len() == expected.len()
        && keys
            .iter()
            .zip(expected)
            .all(|((name, direction), wanted)| name == wanted && is_direction(direction))
}

fn is_direction(value: &Bson) -> bool {
    match value {
        Bson::Int32(n) => *n != 0,
        Bson::Int64(n) => *n != 0,
        Bson::Double(n) => *n != 0.0,
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use mongodb::bson::doc;
    use mongodb::options::IndexOptions;

    use super::*;

    fn has_unique_mint_index(indexes: &[IndexModel]) -> bool {
        has_unique_index(indexes, &["mint"])
    }

    fn has_unique_snapshot_index(indexes: &[IndexModel]) -> bool {
        has_unique_index(indexes, &["token", "capturedAt"])
    }

    fn index(keys: Document, unique: Option<bool>, partial: Option<Document>) -> IndexModel {
        IndexModel::builder()
            .keys(keys)
            .options(
                IndexOptions::builder()
                    .unique(unique)
                    .partial_filter_expression(partial)
                    .build(),
            )
            .build()
    }

    #[test]
    fn a_unique_index_on_mint_alone_is_accepted() {
        let id_only = IndexModel::builder().keys(doc! { "_id": 1 }).build();
        assert!(!has_unique_mint_index(std::slice::from_ref(&id_only)));
        assert!(has_unique_mint_index(&[
            id_only,
            index(doc! { "mint": 1 }, Some(true), None)
        ]));
        // Any numeric spelling of the direction, as the server may return it.
        assert!(has_unique_mint_index(&[index(
            doc! { "mint": 1_i64 },
            Some(true),
            None
        )]));
        assert!(has_unique_mint_index(&[index(
            doc! { "mint": -1.0 },
            Some(true),
            None
        )]));
    }

    #[test]
    fn anything_that_does_not_guarantee_one_token_per_mint_is_refused() {
        let refused = [
            index(doc! { "mint": 1 }, None, None),          // not unique
            index(doc! { "mint": 1 }, Some(false), None),   // explicitly not unique
            index(doc! { "creator": 1 }, Some(true), None), // another field
            index(doc! { "mint": 1, "name": 1 }, Some(true), None), // compound
            index(doc! { "mint": "text" }, Some(true), None), // text index, not an ordering
            index(
                doc! { "mint": 1 },
                Some(true),
                Some(doc! { "status": "watched" }), // partial: some tokens outside the guarantee
            ),
        ];
        for model in refused {
            assert!(
                !has_unique_mint_index(std::slice::from_ref(&model)),
                "{model:?}"
            );
        }
        assert!(!has_unique_mint_index(&[]));
    }

    #[test]
    fn the_unique_token_and_captured_at_index_is_accepted() {
        let wanted = index(doc! { "token": 1, "capturedAt": 1 }, Some(true), None);
        assert!(has_unique_snapshot_index(&[wanted]));
        // The direction is irrelevant to uniqueness; the spelling of the number too.
        let spelled = index(
            doc! { "token": -1_i64, "capturedAt": 1.0 },
            Some(true),
            None,
        );
        assert!(has_unique_snapshot_index(&[spelled]));
    }

    #[test]
    fn anything_that_does_not_guarantee_one_snapshot_per_token_and_instant_is_refused() {
        let refused = [
            index(doc! { "token": 1, "capturedAt": 1 }, None, None), // not unique
            index(doc! { "token": 1, "capturedAt": 1 }, Some(false), None),
            index(doc! { "capturedAt": 1, "token": 1 }, Some(true), None), // reversed order
            index(doc! { "token": 1 }, Some(true), None),                  // key missing
            index(doc! { "capturedAt": 1 }, Some(true), None),             // other key missing
            index(
                doc! { "token": 1, "capturedAt": 1, "isCurveComplete": 1 },
                Some(true),
                None, // extra key
            ),
            index(
                doc! { "token": 1, "capturedAt": 1 },
                Some(true),
                Some(doc! { "isCurveComplete": false }), // partial
            ),
            index(doc! { "token": 1, "capturedAt": "text" }, Some(true), None),
        ];
        for model in refused {
            assert!(
                !has_unique_snapshot_index(std::slice::from_ref(&model)),
                "{model:?}"
            );
        }
        assert!(!has_unique_snapshot_index(&[]));
        // The mint index is not the snapshot index, and the other way round.
        assert!(!has_unique_snapshot_index(&[index(
            doc! { "mint": 1 },
            Some(true),
            None
        )]));
        assert!(!has_unique_mint_index(&[index(
            doc! { "token": 1, "capturedAt": 1 },
            Some(true),
            None
        )]));
    }
}
