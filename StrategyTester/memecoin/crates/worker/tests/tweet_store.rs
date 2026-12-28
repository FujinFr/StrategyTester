//! The tweet verification queue against a real MongoDB. Ignored by default, see `paper_repository.rs`.

mod common;

use chrono::{DateTime, Duration, TimeZone, Utc};
use common::empty_database;
use memecoin_core::{Finding, Handle, TweetReport, Verdict};
use memecoin_worker::repositories::{CheckedTweet, LEASE, MongoTweetStore, TweetStorage};
use mongodb::Database;
use mongodb::bson::{self, Bson, Document, doc};

fn now() -> DateTime<Utc> {
    Utc.timestamp_opt(1_800_000_000, 0).unwrap()
}

fn date(at: DateTime<Utc>) -> bson::DateTime {
    bson::DateTime::from_millis(at.timestamp_millis())
}

/// The document as the API writes it (mongoose: numbers as int32, absent values as null).
async fn ask(db: &Database, tweet_id: &str, due: DateTime<Utc>, status: &str) {
    db.collection("tweetverifications")
        .insert_one(doc! {
            "tweetId": tweet_id, "account": "jack", "mint": Bson::Null, "status": status,
            "requestedAt": date(due), "nextAttemptAt": date(due), "attempts": 0_i32, "verdict": Bson::Null,
            "reasons": [], "author": Bson::Null, "postedAt": Bson::Null, "checkedAt": Bson::Null,
            "lastFoundAt": Bson::Null, "__v": 0_i32,
        })
        .await
        .unwrap();
}

async fn stored(db: &Database, tweet_id: &str) -> Document {
    let found = db
        .collection::<Document>("tweetverifications")
        .find_one(doc! { "tweetId": tweet_id })
        .await;
    found.unwrap().unwrap()
}

fn checked(retry_at: Option<DateTime<Utc>>, author: Option<Handle>) -> CheckedTweet {
    CheckedTweet {
        report: TweetReport {
            verdict: Verdict::FakeOrDeleted,
            findings: vec![Finding::NotFound],
        },
        author,
        posted_at: None,
        checked_at: now(),
        retry_at,
    }
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_request_is_taken_once_oldest_first_until_its_lease_ends() {
    let db = empty_database("tweet_take").await;
    let store = MongoTweetStore::new(&db);
    ask(&db, "2", now() - Duration::seconds(1), "pending").await;
    ask(&db, "1", now() - Duration::seconds(9), "pending").await;
    ask(&db, "3", now() + Duration::seconds(1), "pending").await;
    ask(&db, "4", now() - Duration::seconds(9), "done").await;

    let first = store.take_due(now()).await.unwrap().unwrap();
    assert_eq!((first.tweet_id.as_str(), first.attempts), ("1", 1));
    let second = store.take_due(now()).await.unwrap().unwrap();
    assert_eq!(second.tweet_id, "2");
    assert_eq!(store.take_due(now()).await.unwrap(), None);
    let again = store.take_due(now() + LEASE).await.unwrap().unwrap();
    assert_eq!(again.tweet_id, "3");
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_report_ends_the_request_or_plans_the_next_try() {
    let db = empty_database("tweet_save").await;
    let store = MongoTweetStore::new(&db);
    ask(&db, "1", now(), "pending").await;

    let request = store.take_due(now()).await.unwrap().unwrap();
    let retry = now() + Duration::seconds(30);
    store
        .save(&request, &checked(Some(retry), None))
        .await
        .unwrap();
    let waiting = stored(&db, "1").await;
    assert_eq!(waiting.get_str("status"), Ok("pending"));
    assert_eq!(waiting.get_str("verdict"), Ok("fake_or_deleted"));
    assert_eq!(waiting.get_datetime("nextAttemptAt"), Ok(&date(retry)));
    assert!(waiting.is_null("lastFoundAt"));

    let request = store.take_due(retry).await.unwrap().unwrap();
    assert_eq!(request.attempts, 2);
    store
        .save(&request, &checked(None, Handle::new("Jack")))
        .await
        .unwrap();
    let done = stored(&db, "1").await;
    assert_eq!(done.get_str("status"), Ok("done"));
    assert_eq!(done.get_str("author"), Ok("Jack"));
    assert_eq!(done.get_datetime("lastFoundAt"), Ok(&date(now())));
    assert_eq!(done.get_array("reasons").unwrap().len(), 1);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_late_answer_does_not_replace_the_one_of_a_newer_try() {
    let db = empty_database("tweet_late").await;
    let store = MongoTweetStore::new(&db);
    ask(&db, "1", now(), "pending").await;
    let slow = store.take_due(now()).await.unwrap().unwrap();
    let fast = store.take_due(now() + LEASE).await.unwrap().unwrap();
    store
        .save(&slow, &checked(None, Handle::new("late")))
        .await
        .unwrap();
    assert_eq!(stored(&db, "1").await.get_str("status"), Ok("pending"));
    store.save(&fast, &checked(None, None)).await.unwrap();
    assert!(stored(&db, "1").await.is_null("author"));
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_token_gives_its_ticker_and_its_creation() {
    let db = empty_database("tweet_token").await;
    let store = MongoTweetStore::new(&db);
    assert_eq!(store.token("m").await.unwrap(), None);
    db.collection("tokens")
        .insert_one(doc! { "mint": "m", "symbol": "PEPE", "name": "x", "createdAt": date(now()), "metadataCid": "cid" })
        .await
        .unwrap();
    // stored before the field existed
    db.collection("tokens")
        .insert_one(doc! { "mint": "old", "symbol": "OLD", "createdAt": date(now()) })
        .await
        .unwrap();
    let old = store.token("old").await.unwrap().unwrap();
    assert_eq!(old.metadata_cid, None);
    let token = store.token("m").await.unwrap().unwrap();
    assert_eq!(
        (
            token.symbol.as_str(),
            token.created_at,
            token.metadata_cid.as_deref()
        ),
        ("PEPE", date(now()), Some("cid"))
    );
    db.drop().await.unwrap();
}
