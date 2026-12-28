//! The reputation of the creators against a real MongoDB (ignored by default, see
//! `tokens_repository.rs`).

mod common;

use chrono::{DateTime, TimeDelta, TimeZone, Utc};
use common::empty_database;
use memecoin_core::{MAX_PAST_TOKENS, PastToken, Status};
use memecoin_worker::handlers::refresh_reputations;
use memecoin_worker::models::CreatorReputationDoc;
use memecoin_worker::repositories::MongoReputationStore;
use mongodb::Database;
use mongodb::bson::{self, Bson, Document, doc};

fn now() -> DateTime<Utc> {
    Utc.timestamp_opt(1_800_000_000, 0).unwrap()
}

fn before(minutes: i64) -> bson::DateTime {
    bson::DateTime::from_millis((now() - TimeDelta::minutes(minutes)).timestamp_millis())
}

fn an_hour_ago() -> DateTime<Utc> {
    now() - TimeDelta::hours(1)
}

fn token(mint: &str, creator: &str, minutes: i64) -> Document {
    doc! { "mint": mint, "creator": creator, "createdAt": before(minutes) }
}

fn verdict(mint: &str, minutes: i64, status: &str, score: Option<i64>, sold: Bson) -> Document {
    doc! {
        "mint": mint, "isFinal": true, "evaluatedAt": before(minutes), "status": status,
        "score": score.map(|total| doc! { "total": total }),
        "measures": { "creatorSoldBps": sold },
    }
}

async fn fill(db: &Database, tokens: Vec<Document>, verdicts: Vec<Document>) {
    db.collection("tokens").insert_many(tokens).await.unwrap();
    db.collection("tokenassessments")
        .insert_many(verdicts)
        .await
        .unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn the_past_of_a_creator_is_read_with_the_final_verdicts_only() {
    let db = empty_database("reputation_past").await;
    let mut provisional = verdict("d", 1, "rejected", None, Bson::Int64(9_000));
    provisional.insert("isFinal", false);
    fill(
        &db,
        vec![
            token("a", "dev", 5),
            token("b", "dev", 600),
            token("c", "dev", 700),
            token("d", "dev", 800),
            token("x", "other", 5),
        ],
        vec![
            verdict("a", 2, "rejected", None, Bson::Int64(6_000)),
            // judged long ago: not a reason to compute, but part of the past
            verdict("b", 590, "paper_eligible", Some(80), Bson::Null),
            provisional,
        ],
    )
    .await;
    let store = MongoReputationStore::new(&db);
    let pasts = store.judged_between(an_hour_ago(), now()).await.unwrap();
    assert_eq!(pasts.len(), 1);
    assert_eq!(pasts[0].creator, "dev");
    let expected = [
        PastToken {
            status: Some(Status::Rejected),
            score: None,
            creator_sold_bps: Some(6_000),
        },
        PastToken {
            status: Some(Status::EligiblePaper),
            score: Some(80),
            creator_sold_bps: None,
        },
        PastToken::default(),
        PastToken::default(),
    ];
    assert_eq!(pasts[0].tokens, expected);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn only_creators_judged_since_with_enough_tokens_are_computed() {
    let db = empty_database("reputation_who").await;
    let tokens = [("few", 2), ("old", 3), ("edge", 3), ("two", 3)];
    let tokens = tokens.iter().flat_map(|(creator, count)| {
        (0..*count).map(move |n| token(&format!("{creator}{n}"), creator, 100 + n))
    });
    let watched = |mint, minutes| verdict(mint, minutes, "watched", Some(50), Bson::Int64(0));
    let verdicts = vec![
        watched("few0", 1),
        watched("old0", 60), // exactly `since`: the round before took it
        watched("edge0", 0),
        // two verdicts, one creator
        watched("two0", 1),
        watched("two1", 1),
        watched("unknown", 1),
    ];
    fill(&db, tokens.collect(), verdicts).await;
    let store = MongoReputationStore::new(&db);
    let pasts = store.judged_between(an_hour_ago(), now()).await.unwrap();
    let mut creators: Vec<&str> = pasts.iter().map(|past| past.creator.as_str()).collect();
    creators.sort_unstable();
    assert_eq!(creators, ["edge", "two"]);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn the_latest_tokens_are_kept_when_there_are_too_many() {
    let db = empty_database("reputation_many").await;
    let count = MAX_PAST_TOKENS as i64 + 5;
    let tokens = (0..count).map(|n| token(&format!("m{n}"), "dev", n));
    let verdicts = (0..count).map(|n| {
        let status = if n < MAX_PAST_TOKENS as i64 {
            "watched"
        } else {
            "rejected"
        };
        verdict(&format!("m{n}"), n, status, None, Bson::Null)
    });
    fill(&db, tokens.collect(), verdicts.collect()).await;
    let store = MongoReputationStore::new(&db);
    let pasts = store.judged_between(an_hour_ago(), now()).await.unwrap();
    assert_eq!(pasts[0].tokens.len(), MAX_PAST_TOKENS);
    assert!(
        pasts[0]
            .tokens
            .iter()
            .all(|token| token.status == Some(Status::Watched))
    );
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_reputation_replaces_the_one_before_and_an_unreadable_creator_stops_nobody() {
    let db = empty_database("reputation_save").await;
    let tokens = ["dev", "broken"]
        .iter()
        .flat_map(|creator| (0..3).map(move |n| token(&format!("{creator}{n}"), creator, 100 + n)));
    let verdicts = vec![
        verdict("dev0", 1, "rejected", None, Bson::Int64(0)),
        verdict("broken0", 1, "no such status", None, Bson::Null),
    ];
    fill(&db, tokens.collect(), verdicts).await;
    let store = MongoReputationStore::new(&db);
    let refresh = || refresh_reputations(&store, an_hour_ago(), now());
    assert_eq!(refresh().await.unwrap(), 1);
    let more = ["dev1", "dev2"].map(|mint| verdict(mint, 1, "watched", Some(40), Bson::Int64(0)));
    db.collection::<Document>("tokenassessments")
        .insert_many(more)
        .await
        .unwrap();
    assert_eq!(refresh().await.unwrap(), 1);
    let stored = db.collection::<CreatorReputationDoc>("creatorreputations");
    assert_eq!(stored.count_documents(doc! {}).await.unwrap(), 1);
    let dev = stored
        .find_one(doc! { "_id": "dev" })
        .await
        .unwrap()
        .unwrap();
    let values: Vec<(Option<i64>, i64)> = dev
        .parts
        .iter()
        .map(|part| (part.value, part.sample))
        .collect();
    assert_eq!(values, [(Some(3_333), 3), (None, 2), (Some(0), 3)]);
    db.drop().await.unwrap();
}
