//! The X accounts named by the tokens against a real MongoDB (ignored by default, see
//! `tokens_repository.rs`).

mod common;

use std::sync::Mutex;
use std::time::Duration;

use chrono::{DateTime, TimeDelta, TimeZone, Utc};
use common::empty_database;
use memecoin_core::{Announced, Handle};
use memecoin_worker::handlers::{MAX_READS, read_x_accounts};
use memecoin_worker::integrations::ipfs::AnnouncedAccounts;
use memecoin_worker::repositories::MongoXAccountStore;
use mongodb::Database;
use mongodb::bson::{self, Bson, Document, doc};

/// Answers from the identifier itself, and remembers what was asked.
#[derive(Default)]
struct FakeGateway {
    asked: Mutex<Vec<String>>,
}

impl AnnouncedAccounts for FakeGateway {
    async fn announced(&self, metadata_cid: &str) -> Announced {
        self.asked.lock().unwrap().push(metadata_cid.to_owned());
        match metadata_cid {
            "silent" => Announced::Unavailable,
            "nobody" => Announced::Nobody,
            name => Announced::Account(Handle::new(name).unwrap()),
        }
    }
}

fn now() -> DateTime<Utc> {
    Utc.timestamp_opt(1_800_000_000, 0).unwrap()
}

fn token(mint: &str, cid: impl Into<Bson>, minutes: i64) -> Document {
    let created = now() - TimeDelta::minutes(minutes);
    let created = bson::DateTime::from_millis(created.timestamp_millis());
    doc! { "mint": mint, "metadataCid": cid.into(), "createdAt": created }
}

async fn fill(db: &Database, tokens: Vec<Document>) {
    db.collection("tokens").insert_many(tokens).await.unwrap();
}

/// The stored value; the outer `None` when the token has none.
async fn stored(db: &Database, mint: &str) -> Option<Bson> {
    let tokens = db.collection::<Document>("tokens");
    let token = tokens.find_one(doc! { "mint": mint }).await.unwrap();
    token.unwrap().get("xAccount").cloned()
}

async fn round(db: &Database, gateway: &FakeGateway) -> usize {
    let store = MongoXAccountStore::new(db);
    read_x_accounts(&store, gateway, now(), Duration::ZERO)
        .await
        .unwrap()
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn an_answer_is_stored_once_and_a_silence_is_asked_again() {
    let db = empty_database("x_accounts_answers").await;
    fill(
        &db,
        vec![
            token("named", "LamiScope", 1),
            token("mute", "silent", 2),
            token("anonymous", "nobody", 3),
            token("no cid", Bson::Null, 4),
            token("too old", "late", 60),
        ],
    )
    .await;
    let gateway = FakeGateway::default();
    assert_eq!(round(&db, &gateway).await, 2);
    assert_eq!(stored(&db, "named").await, Some("lamiscope".into()));
    assert_eq!(stored(&db, "anonymous").await, Some(Bson::Null));
    for mint in ["mute", "no cid", "too old"] {
        assert_eq!(stored(&db, mint).await, None, "{mint}");
    }
    assert_eq!(round(&db, &gateway).await, 0);
    let asked = gateway.asked.lock().unwrap().clone();
    assert_eq!(asked, ["LamiScope", "silent", "nobody", "silent"]);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn the_latest_tokens_go_first_and_a_round_is_bounded() {
    let db = empty_database("x_accounts_many").await;
    let minutes = 0..MAX_READS + 5;
    let tokens = minutes.map(|n| token(&format!("m{n}"), format!("a{n}"), n));
    fill(&db, tokens.collect()).await;
    let gateway = FakeGateway::default();
    assert_eq!(round(&db, &gateway).await as i64, MAX_READS);
    assert_eq!(gateway.asked.lock().unwrap()[0], "a0");
    assert_eq!(stored(&db, &format!("m{MAX_READS}")).await, None);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn unreadable_tokens_never_hide_the_ones_behind_them() {
    let db = empty_database("x_accounts_mute").await;
    let mut tokens: Vec<Document> = (1..MAX_READS)
        .map(|n| token(&format!("m{n}"), "silent", 1))
        .collect();
    tokens.push(token("named", "someone", 2));
    fill(&db, tokens).await;
    assert_eq!(round(&db, &FakeGateway::default()).await, 1);
    assert_eq!(stored(&db, "named").await, Some("someone".into()));
    db.drop().await.unwrap();
}
