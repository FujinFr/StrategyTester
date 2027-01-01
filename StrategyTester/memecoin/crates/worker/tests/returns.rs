//! The prices after the final verdicts against a real MongoDB (ignored by default, see
//! `tokens_repository.rs`).

mod common;

use std::sync::Mutex;

use chrono::{DateTime, TimeDelta, TimeZone, Utc};
use common::empty_database;
use memecoin_core::{CurveState, Status};
use memecoin_worker::handlers::{Round, take_round};
use memecoin_worker::integrations::solana_rpc::{CurveReader, RpcFailure};
use memecoin_worker::models::{
    ReturnMeasureDoc, ReturnOutcome, ReturnRowDoc, TokenReturnDoc, TokenStatus,
};
use memecoin_worker::repositories::{AssessmentStorage, MongoAssessmentStore, MongoReturnStore};
use memecoin_worker::services::{CreditMeter, PriceStart};
use mongodb::Database;
use mongodb::bson::{Document, doc};

const SOL: u64 = 1_000_000_000;

fn verdict_at() -> DateTime<Utc> {
    Utc.timestamp_opt(1_800_000_000, 0).unwrap()
}

fn after(secs: i64) -> DateTime<Utc> {
    verdict_at() + TimeDelta::seconds(secs)
}

fn curve(virtual_sol: u64, complete: bool) -> CurveState {
    CurveState {
        virtual_sol_reserves: virtual_sol * SOL,
        virtual_token_reserves: 1_000_000,
        real_sol_reserves: 0,
        real_token_reserves: 0,
        complete,
    }
}

/// The address of a curve says its state: `"45"` holds 45 SOL, `"done"` graduated, anything else is gone.
#[derive(Default)]
struct FakeChain {
    asked: Mutex<Vec<usize>>,
    is_down: bool,
}

impl CurveReader for FakeChain {
    async fn curves(&self, addresses: &[&str]) -> Result<Vec<Option<CurveState>>, RpcFailure> {
        self.asked.lock().unwrap().push(addresses.len());
        if self.is_down {
            return Err(RpcFailure::Status(429));
        }
        let state = |address: &&str| match *address {
            "done" => Some(curve(99, true)),
            sol => sol.parse().ok().map(|sol| curve(sol, false)),
        };
        Ok(addresses.iter().map(state).collect())
    }
}

/// A token judged at [`verdict_at`], with 30 SOL in its curve.
async fn follow(db: &Database, mint: &str, address: &str, status: Status) {
    let start = PriceStart {
        mint: mint.to_owned(),
        curve: address.to_owned(),
        status,
        at: 1_800_000_000,
        state: curve(30, false),
    };
    MongoAssessmentStore::new(db)
        .follow_price(&start)
        .await
        .unwrap();
}

async fn round(db: &Database, chain: &FakeChain, now: DateTime<Utc>) -> Round {
    let mut meter = CreditMeter::new(1_000_000, 100);
    take_round(&MongoReturnStore::new(db), chain, &mut meter, now)
        .await
        .unwrap()
}

async fn outcomes(db: &Database, mint: &str) -> Vec<(ReturnOutcome, Option<i64>)> {
    let token = db
        .collection::<TokenReturnDoc>("tokenreturns")
        .find_one(doc! { "mint": mint })
        .await
        .unwrap()
        .unwrap();
    let pairs = token.measures.iter().map(|m| (m.outcome, m.return_bps));
    pairs.collect()
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_token_is_read_at_each_horizon_then_left_alone() {
    let db = empty_database("returns_horizons").await;
    let chain = FakeChain::default();
    follow(&db, "M", "45", Status::Watched).await;
    follow(&db, "M", "1", Status::Rejected).await; // asked twice: the first start stays
    assert_eq!(round(&db, &chain, after(59)).await, Round::default());
    for secs in [60, 300, 3_600, 86_400] {
        assert_eq!(round(&db, &chain, after(secs)).await.settled, 1, "{secs} s");
        assert_eq!(round(&db, &chain, after(secs)).await.settled, 0, "once");
    }
    let measured = (ReturnOutcome::Measured, Some(5_000));
    assert_eq!(outcomes(&db, "M").await, [measured; 4]);
    assert_eq!(chain.asked.lock().unwrap().len(), 4);
    let waiting = doc! { "nextDueAt": { "$exists": true } };
    let tokens = db.collection::<Document>("tokenreturns");
    assert_eq!(tokens.count_documents(waiting).await.unwrap(), 0);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn what_was_not_read_in_time_is_missing_and_what_graduated_stays_so() {
    let db = empty_database("returns_missing").await;
    follow(&db, "M", "45", Status::Watched).await;
    follow(&db, "G", "done", Status::Watched).await;
    follow(&db, "X", "gone", Status::Watched).await;
    let down = FakeChain {
        is_down: true,
        ..FakeChain::default()
    };
    let failed = round(&db, &down, after(60)).await;
    assert_eq!((failed.settled, failed.left), (0, 3));
    let chain = FakeChain::default();
    assert_eq!(round(&db, &chain, after(90)).await.settled, 3);
    // the worker was stopped: 5 min is lost, 1 h is still in time
    assert_eq!(round(&db, &chain, after(3_700)).await.settled, 3);
    let missing = (ReturnOutcome::Missing, None);
    let measured = (ReturnOutcome::Measured, Some(5_000));
    let graduated = (ReturnOutcome::Graduated, None);
    assert_eq!(outcomes(&db, "M").await, [measured, missing, measured]);
    assert_eq!(outcomes(&db, "G").await, [graduated; 3]);
    assert_eq!(outcomes(&db, "X").await, [missing; 3]);
    assert_eq!(*chain.asked.lock().unwrap(), [3, 2], "G is not read again");
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn curves_are_read_a_hundred_at_a_time() {
    let db = empty_database("returns_chunks").await;
    for n in 0..101 {
        follow(&db, &format!("M{n}"), "45", Status::Watched).await;
    }
    let chain = FakeChain::default();
    assert_eq!(round(&db, &chain, after(60)).await.settled, 101);
    assert_eq!(*chain.asked.lock().unwrap(), [100, 1]);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn an_unreadable_document_does_not_stop_the_other_tokens() {
    let db = empty_database("returns_unreadable").await;
    let long_ago = mongodb::bson::DateTime::from_millis(0);
    db.collection::<Document>("tokenreturns")
        .insert_one(doc! { "mint": "bad", "nextDueAt": long_ago })
        .await
        .unwrap();
    follow(&db, "M", "45", Status::Watched).await;
    assert_eq!(
        round(&db, &FakeChain::default(), after(60)).await.settled,
        1
    );
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn measures_are_added_only_to_those_the_token_was_read_with() {
    let db = empty_database("returns_conflict").await;
    follow(&db, "M", "45", Status::Watched).await;
    let store = MongoReturnStore::new(&db);
    let token = store.due(after(60), 1).await.unwrap().remove(0);
    let measure = ReturnMeasureDoc {
        horizon_secs: 60,
        outcome: ReturnOutcome::Missing,
        return_bps: None,
        at: token.started_at,
    };
    let measures = [measure];
    assert!(store.add(&token, &measures, None).await.unwrap());
    assert!(!store.add(&token, &measures, None).await.unwrap());
    assert_eq!(outcomes(&db, "M").await.len(), 1);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn the_report_counts_each_outcome_and_the_median_of_the_measured_ones() {
    let db = empty_database("returns_report").await;
    let store = MongoReturnStore::new(&db);
    assert!(store.refresh(after(0)).await.unwrap().rows.is_empty());
    for (mint, address) in [
        ("a", "15"),
        ("b", "45"),
        ("c", "60"),
        ("d", "done"),
        ("e", "gone"),
    ] {
        follow(&db, mint, address, Status::Watched).await;
    }
    follow(&db, "f", "gone", Status::Rejected).await;
    round(&db, &FakeChain::default(), after(60)).await;
    let report = store.refresh(after(61)).await.unwrap();
    let row = |status, measured, graduated, missing, rose, doubled, median| ReturnRowDoc {
        status,
        horizon_secs: 60,
        measured,
        graduated,
        missing,
        rose,
        doubled,
        median_return_bps: median,
    };
    assert_eq!(
        report.rows,
        [
            row(TokenStatus::Rejected, 0, 0, 1, 0, 0, None),
            row(TokenStatus::Watched, 3, 1, 1, 2, 1, Some(5_000)),
        ]
    );
    let a_week_later = store.refresh(after(7 * 86_400)).await.unwrap();
    assert!(a_week_later.rows.is_empty());
    assert_eq!(
        db.collection::<Document>("returnreports")
            .count_documents(doc! {})
            .await
            .unwrap(),
        1
    );
    db.drop().await.unwrap();
}
