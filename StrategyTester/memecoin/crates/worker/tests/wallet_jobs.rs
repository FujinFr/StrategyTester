//! The queue of the wallet events against a real MongoDB. Ignored by default, see `paper_repository.rs`.

mod common;

use std::collections::BTreeSet;

use chrono::{DateTime, Duration, TimeZone, Utc};
use common::empty_database;
use memecoin_core::classify;
use memecoin_worker::models::{WalletEventDoc, WalletTradeDoc};
use memecoin_worker::repositories::{
    JobOutcome, MongoWalletJobs, MongoWatchedWallets, WALLET_JOB_LEASE, WalletJobs, WatchedWallets,
    unique_wallet_trade_index_exists,
};
use mongodb::bson::{self, Bson, Document, doc};
use mongodb::options::IndexOptions;
use mongodb::{Database, IndexModel};

fn now() -> DateTime<Utc> {
    Utc.timestamp_opt(1_800_000_000, 0).unwrap()
}

fn date(at: DateTime<Utc>) -> bson::DateTime {
    bson::DateTime::from_millis(at.timestamp_millis())
}

/// As mongoose writes it: a number is an int32, or a double above 2^31.
fn payload(signature: &str) -> Document {
    let change = doc! { "userAccount": "W", "tokenAccount": "Ata", "mint": "Meme", "rawTokenAmount": { "decimals": 6_i32, "tokenAmount": "42" } };
    doc! {
        "signature": signature, "feePayer": "W", "timestamp": 1_800_000_000_i32, "fee": 5_000_i32,
        "accountData": [
            { "account": "W", "nativeBalanceChange": -3_000_005_000.0, "tokenBalanceChanges": [] },
            { "account": "Ata", "nativeBalanceChange": 0_i32, "tokenBalanceChanges": [change] },
        ],
    }
}

async fn queue(db: &Database, signature: &str, due: DateTime<Utc>, status: &str) {
    db.collection("jobs")
        .insert_one(doc! {
            "kind": "walletEvent", "signature": signature, "payload": payload(signature), "status": status,
            "createdAt": date(due), "attempts": 0_i32, "nextAttemptAt": date(due), "finishedAt": Bson::Null,
            "error": Bson::Null, "__v": 0_i32,
        })
        .await
        .unwrap();
}

async fn job(db: &Database, signature: &str) -> Document {
    let found = db
        .collection::<Document>("jobs")
        .find_one(doc! { "signature": signature })
        .await;
    found.unwrap().unwrap()
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_job_is_taken_once_oldest_first_until_its_lease_ends_or_it_is_closed() {
    let db = empty_database("wallet_take").await;
    let store = MongoWalletJobs::new(&db);
    queue(&db, "second", now() - Duration::seconds(1), "pending").await;
    queue(&db, "first", now() - Duration::seconds(9), "pending").await;
    queue(&db, "done", now() - Duration::seconds(9), "done").await;

    let first = store.take_due(now()).await.unwrap().unwrap();
    assert_eq!(
        (first.payload.get_str("signature"), first.attempts),
        (Ok("first"), 1)
    );
    let second = store.take_due(now()).await.unwrap().unwrap();
    assert_eq!(store.take_due(now()).await.unwrap(), None);

    store.close(&first, &JobOutcome::Done, now()).await.unwrap();
    let failed = JobOutcome::Failed("why".into());
    // too late: closed already
    store.close(&first, &failed, now()).await.unwrap();
    let closed = job(&db, "first").await;
    assert_eq!(closed.get_str("status"), Ok("done"));
    assert!(closed.is_null("error"));
    assert_eq!(closed.get_datetime("finishedAt"), Ok(&date(now())));

    let later = now() + WALLET_JOB_LEASE;
    let again = store.take_due(later).await.unwrap().unwrap();
    assert_eq!((again.id, again.attempts), (second.id, 2));
    store.close(&again, &failed, later).await.unwrap();
    assert_eq!(job(&db, "second").await.get_str("error"), Ok("why"));
    assert_eq!(
        store.take_due(later + WALLET_JOB_LEASE).await.unwrap(),
        None
    );
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn only_the_active_wallets_are_watched() {
    let db = empty_database("wallet_watched").await;
    let store = MongoWalletJobs::new(&db);
    let wallet = |address: &str, active: bool| doc! { "address": address, "active": active, "createdAt": date(now()), "deactivatedAt": Bson::Null };
    db.collection("watchedwallets")
        .insert_many([wallet("A", true), wallet("B", false), wallet("C", true)])
        .await
        .unwrap();
    let watched = store.watched(&BTreeSet::from(["A", "B", "Z"])).await;
    assert_eq!(watched.unwrap(), BTreeSet::from(["A".to_owned()]));
    let active = MongoWatchedWallets::new(&db).active().await.unwrap();
    assert_eq!(active, BTreeSet::from(["A".to_owned(), "C".to_owned()]));
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn the_event_stored_by_the_api_gives_one_trade_even_read_twice() {
    let db = empty_database("wallet_trade").await;
    let store = MongoWalletJobs::new(&db);
    assert!(!unique_wallet_trade_index_exists(&db).await.unwrap());
    let unique = IndexOptions::builder().unique(true).build();
    let index = IndexModel::builder()
        .keys(doc! { "signature": 1, "wallet": 1 })
        .options(unique)
        .build();
    let trades = db.collection::<Document>("wallettrades");
    trades.create_index(index).await.unwrap();
    assert!(unique_wallet_trade_index_exists(&db).await.unwrap());

    queue(&db, "sig", now(), "pending").await;
    let job = store.take_due(now()).await.unwrap().unwrap();
    let event: WalletEventDoc = bson::from_document(job.payload).unwrap();
    let action = classify(&event.changes_of("W"));
    let trade =
        WalletTradeDoc::new(&event, "W", action, event.traded_at().unwrap(), now()).unwrap();
    assert!(store.record(&trade).await.unwrap());
    assert!(!store.record(&trade).await.unwrap(), "already there");

    assert_eq!(trades.count_documents(doc! {}).await.unwrap(), 1);
    let stored = trades.find_one(doc! {}).await.unwrap().unwrap();
    assert_eq!(stored.get_str("kind"), Ok("buy"));
    assert_eq!(
        stored.get_decimal128("paidLamports").unwrap().to_string(),
        "3000000000"
    );
    assert_eq!(stored.get_datetime("tradedAt"), Ok(&date(now())));
    assert!(stored.is_null("paidStableUnits") && stored.is_null("reason"));
    db.drop().await.unwrap();
}
