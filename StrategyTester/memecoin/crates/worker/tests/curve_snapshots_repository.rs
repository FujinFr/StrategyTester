//! The snapshot writer against a real MongoDB. Ignored by default (needs a server):
//!
//! ```text
//! docker run -d --rm -p 27017:27017 mongo:7
//! MONGODB_TEST_URI=mongodb://localhost:27017 cargo test -p memecoin-worker --test curve_snapshots_repository -- --ignored
//! ```
//!
//! Each test uses its own throw-away database and drops it at the end.

mod common;

use std::time::Duration;

use chrono::{DateTime, TimeZone, Utc};
use common::empty_database;
use memecoin_core::CurveState;
use memecoin_worker::models::CurveSnapshotDoc;
use memecoin_worker::repositories::{
    MongoSnapshotWriter, WriteOutcome, unique_snapshot_index_exists,
};
use mongodb::bson::{self, Document, doc, oid::ObjectId};
use mongodb::options::IndexOptions;
use mongodb::{Database, IndexModel};

const MINT: &str = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

async fn create_snapshot_index(db: &Database, unique: bool) {
    db.collection::<Document>("curvesnapshots")
        .create_index(
            IndexModel::builder()
                .keys(doc! { "token": 1, "capturedAt": 1 })
                .options(IndexOptions::builder().unique(unique).build())
                .build(),
        )
        .await
        .unwrap();
}

/// The database the API's `syncIndexes` would have left: the unique snapshot index in place.
async fn scratch_database(test: &str) -> Database {
    let db = empty_database(test).await;
    create_snapshot_index(&db, true).await;
    db
}

async fn insert_token(db: &Database, mint: &str) -> ObjectId {
    let result = db
        .collection::<Document>("tokens")
        .insert_one(doc! { "mint": mint })
        .await
        .unwrap();
    result.inserted_id.as_object_id().unwrap()
}

const RAW_LIFE: Duration = Duration::from_secs(7 * 24 * 3_600);

fn state() -> CurveState {
    CurveState {
        virtual_sol_reserves: u64::MAX,
        virtual_token_reserves: 1_073_000_000_000_000,
        real_sol_reserves: 0,
        real_token_reserves: 793_100_000_000_000,
        complete: false,
    }
}

fn at(millis: i64) -> DateTime<Utc> {
    Utc.timestamp_millis_opt(millis).unwrap()
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn the_start_up_check_sees_the_unique_snapshot_index_or_its_absence() {
    let db = empty_database("snapindex").await;
    // The API never ran: no collection at all.
    assert!(!unique_snapshot_index_exists(&db).await.unwrap());
    create_snapshot_index(&db, false).await;
    assert!(!unique_snapshot_index_exists(&db).await.unwrap());
    db.collection::<Document>("curvesnapshots")
        .drop_index("token_1_capturedAt_1")
        .await
        .unwrap();
    create_snapshot_index(&db, true).await;
    assert!(unique_snapshot_index_exists(&db).await.unwrap());
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_snapshot_is_stored_and_read_back_exactly() {
    let db = scratch_database("snapstore").await;
    let token = insert_token(&db, MINT).await;
    let writer = MongoSnapshotWriter::new(&db, RAW_LIFE);

    let outcome = writer
        .write(MINT, at(1_800_000_000_123), &state(), false)
        .await;
    assert_eq!(outcome.unwrap(), WriteOutcome::Inserted);

    let stored: CurveSnapshotDoc = db
        .collection::<CurveSnapshotDoc>("curvesnapshots")
        .find_one(doc! {})
        .await
        .unwrap()
        .expect("one snapshot");
    assert_eq!(
        stored,
        CurveSnapshotDoc::new(token, at(1_800_000_000_123), &state(), false)
    );
    // The value above 2^63 survives as an exact Decimal128.
    assert_eq!(
        stored.virtual_sol_reserves.to_string(),
        u64::MAX.to_string()
    );
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn writing_the_same_instant_twice_is_a_duplicate_not_an_error() {
    let db = scratch_database("snapdup").await;
    insert_token(&db, MINT).await;
    let writer = MongoSnapshotWriter::new(&db, RAW_LIFE);

    let first = writer
        .write(MINT, at(1_800_000_000_000), &state(), false)
        .await;
    let second = writer
        .write(MINT, at(1_800_000_000_000), &state(), false)
        .await;
    let later = writer
        .write(MINT, at(1_800_000_001_000), &state(), false)
        .await;

    assert_eq!(first.unwrap(), WriteOutcome::Inserted);
    assert_eq!(second.unwrap(), WriteOutcome::Duplicate);
    assert_eq!(later.unwrap(), WriteOutcome::Inserted);
    let count = db
        .collection::<Document>("curvesnapshots")
        .count_documents(doc! {})
        .await
        .unwrap();
    assert_eq!(count, 2);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn an_unknown_mint_writes_nothing_and_is_not_cached() {
    let db = scratch_database("snapunknown").await;
    let writer = MongoSnapshotWriter::new(&db, RAW_LIFE);

    let outcome = writer
        .write(MINT, at(1_800_000_000_000), &state(), false)
        .await;
    assert_eq!(outcome.unwrap(), WriteOutcome::UnknownToken);

    // The token shows up afterwards: the earlier miss must not be remembered.
    insert_token(&db, MINT).await;
    let outcome = writer
        .write(MINT, at(1_800_000_000_000), &state(), false)
        .await;
    assert_eq!(outcome.unwrap(), WriteOutcome::Inserted);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn the_token_id_is_looked_up_once_then_served_from_the_cache() {
    let db = scratch_database("snapcache").await;
    insert_token(&db, MINT).await;
    let writer = MongoSnapshotWriter::new(&db, RAW_LIFE);
    let first = writer
        .write(MINT, at(1_800_000_000_000), &state(), false)
        .await;
    assert_eq!(first.unwrap(), WriteOutcome::Inserted);

    // Without the cache the next write would not find the token any more.
    db.collection::<Document>("tokens")
        .delete_many(doc! {})
        .await
        .unwrap();
    let second = writer
        .write(MINT, at(1_800_000_001_000), &state(), false)
        .await;
    assert_eq!(second.unwrap(), WriteOutcome::Inserted);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn one_snapshot_per_minute_and_the_end_of_the_curve_are_kept_for_good() {
    let db = scratch_database("snapkeep").await;
    insert_token(&db, MINT).await;
    let writer = MongoSnapshotWriter::new(&db, RAW_LIFE);
    let minute = 1_800_000_000_000; // a whole minute
    let end = CurveState {
        complete: true,
        ..state()
    };
    for (after, state) in [
        (0, state()),
        (59_999, state()),
        (60_000, state()),
        (61_000, state()),
        (62_000, end),
    ] {
        writer
            .write(MINT, at(minute + after), &state, false)
            .await
            .unwrap();
    }
    // a replay changes nothing, even by a worker that remembers nothing
    let writer = MongoSnapshotWriter::new(&db, RAW_LIFE);
    writer
        .write(MINT, at(minute + 59_999), &state(), false)
        .await
        .unwrap();

    let mut found = db
        .collection::<CurveSnapshotDoc>("curvesnapshots")
        .find(doc! {})
        .sort(doc! { "capturedAt": 1 })
        .await
        .unwrap();
    let mut lives: Vec<Option<i64>> = Vec::new();
    while found.advance().await.unwrap() {
        let doc = found.deserialize_current().unwrap();
        let life =
            |end: bson::DateTime| end.timestamp_millis() - doc.captured_at.timestamp_millis();
        lives.push(doc.expires_at.map(life));
    }
    let week = Some(604_800_000);
    assert_eq!(lives, [None, week, None, week, None]);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_repeat_is_flagged_expires_and_leaves_its_minute_to_the_next_change() {
    let db = scratch_database("snaprepeat").await;
    insert_token(&db, MINT).await;
    let writer = MongoSnapshotWriter::new(&db, RAW_LIFE);
    let minute = 1_800_000_000_000; // a whole minute
    for (after, is_repeat) in [(0, false), (60_000, true), (61_000, false)] {
        writer
            .write(MINT, at(minute + after), &state(), is_repeat)
            .await
            .unwrap();
    }

    let mut found = db
        .collection::<Document>("curvesnapshots")
        .find(doc! {})
        .sort(doc! { "capturedAt": 1 })
        .await
        .unwrap();
    let mut stored: Vec<(Option<bool>, bool)> = Vec::new();
    while found.advance().await.unwrap() {
        let doc = found.deserialize_current().unwrap();
        stored.push((doc.get_bool("isRepeat").ok(), doc.contains_key("expiresAt")));
    }
    assert_eq!(stored, [(None, false), (Some(true), true), (None, false)]);
    db.drop().await.unwrap();
}
