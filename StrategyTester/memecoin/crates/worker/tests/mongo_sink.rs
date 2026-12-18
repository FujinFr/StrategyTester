//! The real MongoDB sink against a real MongoDB. Ignored by default (needs a server):
//!
//! ```text
//! docker run -d --rm -p 27017:27017 mongo:7
//! MONGODB_TEST_URI=mongodb://localhost:27017 cargo test -p memecoin-worker --test mongo_sink -- --ignored
//! ```
//!
//! Each test uses its own throw-away database and drops it at the end.

mod common;

use std::sync::Arc;

use chrono::{TimeZone, Utc};
use common::{address, create_event};
use memecoin_worker::integrations::pumpportal::parse_new_token;
use memecoin_worker::repositories::{
    MongoTokenSink, RecordOutcome, TokenSink, unique_mint_index_exists,
};
use mongodb::bson::{Bson, Document, doc};
use mongodb::options::IndexOptions;
use mongodb::{Client, Database, IndexModel};

/// A throw-away database with NO collection yet.
async fn empty_database(test: &str) -> Database {
    let uri = std::env::var("MONGODB_TEST_URI").expect("set MONGODB_TEST_URI to run this test");
    let client = Client::with_uri_str(uri).await.unwrap();
    let unique = Utc::now().timestamp_nanos_opt().unwrap();
    client.database(&format!("worker_it_{test}_{unique}"))
}

async fn create_mint_index(db: &Database, unique: bool) {
    db.collection::<Document>("tokens")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "mint": 1 })
                .options(IndexOptions::builder().unique(unique).build())
                .build(),
        )
        .await
        .unwrap();
}

/// Same, with the index the API's `syncIndexes` creates in production (the worker never creates
/// indexes itself).
async fn scratch_database(test: &str) -> Database {
    let db = empty_database(test).await;
    create_mint_index(&db, true).await;
    db
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn the_start_up_check_sees_the_unique_mint_index_or_its_absence() {
    let db = empty_database("index").await;
    // The API never ran: no collection at all.
    assert!(!unique_mint_index_exists(&db).await.unwrap());
    // A plain index is not enough.
    create_mint_index(&db, false).await;
    assert!(!unique_mint_index_exists(&db).await.unwrap());
    db.collection::<Document>("tokens")
        .drop_index("mint_1")
        .await
        .unwrap();
    create_mint_index(&db, true).await;
    assert!(unique_mint_index_exists(&db).await.unwrap());
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_token_is_stored_with_the_entity_fields_and_a_duplicate_changes_nothing() {
    let db = scratch_database("dup").await;
    let sink = MongoTokenSink::new(&db);
    let event = parse_new_token(&create_event(1)).unwrap();
    let at = Utc.timestamp_opt(1_800_000_000, 0).unwrap();

    assert_eq!(
        sink.record(&event, at).await.unwrap(),
        RecordOutcome::Inserted
    );
    let later = Utc.timestamp_opt(1_800_000_500, 0).unwrap();
    assert_eq!(
        sink.record(&event, later).await.unwrap(),
        RecordOutcome::AlreadyKnown
    );

    let tokens = db.collection::<Document>("tokens");
    assert_eq!(tokens.count_documents(doc! {}).await.unwrap(), 1);
    let stored = tokens
        .find_one(doc! { "mint": address(1) })
        .await
        .unwrap()
        .unwrap();
    assert!(matches!(stored.get("_id"), Some(Bson::ObjectId(_))));
    assert_eq!(stored.get_str("name").unwrap(), "Token 1");
    assert_eq!(stored.get_str("symbol").unwrap(), "T1");
    assert_eq!(stored.get_str("creator").unwrap(), address(1_001));
    assert_eq!(stored.get_str("status").unwrap(), "watched");
    // BSON date, milliseconds, and the FIRST event's instant: `$setOnInsert` never overwrites.
    assert_eq!(
        stored.get_datetime("createdAt").unwrap().timestamp_millis(),
        1_800_000_000_000
    );
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn concurrent_events_for_one_mint_create_exactly_one_token() {
    let db = scratch_database("race").await;
    let sink = Arc::new(MongoTokenSink::new(&db));
    let event = parse_new_token(&create_event(2)).unwrap();

    let mut jobs = Vec::new();
    for _ in 0..20 {
        let (sink, event) = (Arc::clone(&sink), event.clone());
        jobs.push(tokio::spawn(async move {
            sink.record(&event, Utc::now()).await.unwrap()
        }));
    }
    let mut inserted = 0;
    for job in jobs {
        if job.await.unwrap() == RecordOutcome::Inserted {
            inserted += 1;
        }
    }
    assert_eq!(inserted, 1);
    let count = db
        .collection::<Document>("tokens")
        .count_documents(doc! {})
        .await
        .unwrap();
    assert_eq!(count, 1);
    db.drop().await.unwrap();
}
