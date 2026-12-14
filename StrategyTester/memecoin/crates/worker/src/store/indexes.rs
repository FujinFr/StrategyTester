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
pub(super) const TOKENS_COLLECTION: &str = "tokens";
/// MongoDB's "namespace not found" code: `listIndexes` on a collection that does not exist yet.
const NAMESPACE_NOT_FOUND: i32 = 26;

/// `true` when `tokens` has a unique index on `mint` alone. A missing collection means the API
/// never started, so no index either: `false`, not an error.
pub async fn unique_mint_index_exists(database: &Database) -> Result<bool, mongodb::error::Error> {
    let listing: Result<Cursor<IndexModel>, mongodb::error::Error> = database
        .collection::<Document>(TOKENS_COLLECTION)
        .list_indexes()
        .await;
    let cursor = match listing {
        Ok(cursor) => cursor,
        Err(e) if is_namespace_not_found(&e) => return Ok(false),
        Err(e) => return Err(e),
    };
    match cursor.try_collect::<Vec<IndexModel>>().await {
        Ok(indexes) => Ok(has_unique_mint_index(&indexes)),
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

/// Pure part of the check. The index must be on `mint` only, unique, and not partial (a partial
/// index leaves some documents outside the guarantee).
fn has_unique_mint_index(indexes: &[IndexModel]) -> bool {
    indexes.iter().any(|index| {
        let options = index.options.as_ref();
        let unique = options.and_then(|o| o.unique) == Some(true);
        let partial = options.is_some_and(|o| o.partial_filter_expression.is_some());
        unique && !partial && is_single_key_on_mint(&index.keys)
    })
}

/// `{ mint: 1 }` (or `-1`); the number may come back as int32, int64 or double.
fn is_single_key_on_mint(keys: &Document) -> bool {
    keys.len() == 1
        && match keys.get("mint") {
            Some(Bson::Int32(n)) => *n != 0,
            Some(Bson::Int64(n)) => *n != 0,
            Some(Bson::Double(n)) => *n != 0.0,
            _ => false,
        }
}

#[cfg(test)]
mod tests {
    use mongodb::bson::doc;
    use mongodb::options::IndexOptions;

    use super::*;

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
}
