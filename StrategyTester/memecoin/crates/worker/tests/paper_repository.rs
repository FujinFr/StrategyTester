//! The paper store and the curve reader against a real MongoDB. Ignored by default:
//!
//! ```text
//! docker run -d --rm -p 27017:27017 mongo:7
//! MONGODB_TEST_URI=mongodb://localhost:27017 cargo test -p memecoin-worker --test paper_repository -- --ignored
//! ```

mod common;

use std::time::Duration;

use std::num::NonZeroU64;

use chrono::{DateTime, TimeZone, Utc};
use common::empty_database;
use memecoin_core::{
    CurveState, ExitReason, Fill, Leg, PaperOutcome, Unevaluable, ValidPaperConfig,
};
use memecoin_worker::handlers::PaperDesk;
use memecoin_worker::models::{PaperPerformanceDoc, PaperStrategy};
use memecoin_worker::repositories::{
    MongoCurveReader, MongoPaperStore, MongoPerformanceStore, MongoSnapshotWriter, PaperSignal,
    PaperStorage, PaperStoreError, SaveOutcome, unique_paper_indexes_exist,
};
use mongodb::bson::{Document, doc};
use mongodb::options::IndexOptions;
use mongodb::{Database, IndexModel};

const MINT: &str = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";
const SIGNAL_AT: u64 = 1_800_000_000;

async fn create_unique_index(db: &Database, collection: &str, keys: Document) {
    let options = IndexOptions::builder().unique(true).build();
    db.collection::<Document>(collection)
        .create_index(IndexModel::builder().keys(keys).options(options).build())
        .await
        .unwrap();
}

/// The database the API's `syncIndexes` would have left.
async fn scratch_database(test: &str) -> Database {
    let db = empty_database(test).await;
    create_unique_index(&db, "paperpositions", doc! { "mint": 1, "signalAt": 1 }).await;
    create_unique_index(&db, "papertrades", doc! { "positionId": 1, "side": 1 }).await;
    db
}

fn signal() -> PaperSignal {
    PaperSignal {
        mint: MINT.into(),
        strategy: PaperStrategy::Baseline,
        at: SIGNAL_AT,
        reasons: vec!["new token".into()],
    }
}

fn fill(at: u64, sol_lamports: u64) -> Fill {
    Fill {
        at,
        curve_at: at - 2,
        sol_lamports,
        tokens: 3_500_000_000_000,
        curve_lamports: sol_lamports - 1_000,
    }
}

fn entry() -> Fill {
    fill(SIGNAL_AT + 5, 100_000_000)
}

fn open() -> PaperOutcome {
    PaperOutcome::Open {
        entry: entry(),
        mark: None,
        pending_exit: None,
    }
}

fn closed() -> PaperOutcome {
    PaperOutcome::Closed {
        entry: entry(),
        exit: fill(SIGNAL_AT + 65, 150_000_000),
        reason: ExitReason::TakeProfit,
        pnl_lamports: 50_000_000,
    }
}

fn unevaluable() -> PaperOutcome {
    PaperOutcome::Unevaluable {
        entry: Some(entry()),
        reason: Unevaluable::CurveComplete { leg: Leg::Exit },
    }
}

async fn count(db: &Database, collection: &str) -> u64 {
    db.collection::<Document>(collection)
        .count_documents(doc! {})
        .await
        .unwrap()
}

async fn only_position(db: &Database) -> Document {
    assert_eq!(count(db, "paperpositions").await, 1);
    let positions = db.collection::<Document>("paperpositions");
    positions.find_one(doc! {}).await.unwrap().unwrap()
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn the_start_up_check_needs_both_unique_indexes() {
    let db = empty_database("paperindex").await;
    assert!(!unique_paper_indexes_exist(&db).await.unwrap());
    create_unique_index(&db, "paperpositions", doc! { "mint": 1, "signalAt": 1 }).await;
    assert!(!unique_paper_indexes_exist(&db).await.unwrap());
    create_unique_index(&db, "papertrades", doc! { "positionId": 1, "side": 1 }).await;
    assert!(unique_paper_indexes_exist(&db).await.unwrap());
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn nothing_is_stored_when_nothing_was_bought() {
    let db = scratch_database("papernone").await;
    let store = MongoPaperStore::new(&db);
    let never_bought = PaperOutcome::Unevaluable {
        entry: None,
        reason: Unevaluable::NoCurve { leg: Leg::Entry },
    };
    for (outcome, expected) in [
        (PaperOutcome::Pending, SaveOutcome::NotYet),
        (never_bought, SaveOutcome::NeverBought),
    ] {
        let saved = store.save(&signal(), &outcome).await.unwrap();
        assert_eq!(saved, expected);
    }
    assert_eq!(count(&db, "paperpositions").await, 0);
    assert_eq!(count(&db, "papertrades").await, 0);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_position_opens_once_then_closes_with_its_two_trades() {
    let db = scratch_database("paperclose").await;
    let store = MongoPaperStore::new(&db);
    for _ in 0..2 {
        let saved = store.save(&signal(), &open()).await.unwrap();
        assert_eq!(saved, SaveOutcome::Open);
    }
    let position = only_position(&db).await;
    assert_eq!(position.get_str("status").unwrap(), "open");
    assert_eq!(position.get_str("mint").unwrap(), MINT);
    // Absent, never an explicit null.
    for key in [
        "closedAt",
        "exitSolLamports",
        "exitReason",
        "unevaluableReason",
    ] {
        assert!(!position.contains_key(key), "{key}");
    }
    assert_eq!(count(&db, "papertrades").await, 1);

    for _ in 0..2 {
        let saved = store.save(&signal(), &closed()).await.unwrap();
        assert_eq!(saved, SaveOutcome::Final);
    }
    let position = only_position(&db).await;
    assert_eq!(position.get_str("status").unwrap(), "closed");
    assert_eq!(position.get_str("exitReason").unwrap(), "takeProfit");
    let exit = position.get_decimal128("exitSolLamports").unwrap();
    assert_eq!(exit.to_string(), "150000000");
    let closed_at = position.get_datetime("closedAt").unwrap();
    assert_eq!(closed_at.timestamp_millis(), 1_800_000_065_000);

    assert_eq!(count(&db, "papertrades").await, 2);
    let trades = db.collection::<Document>("papertrades");
    let sell = trades.find_one(doc! { "side": "sell" }).await.unwrap();
    let sell = sell.expect("one sell");
    assert_eq!(
        sell.get_object_id("positionId"),
        position.get_object_id("_id")
    );
    let curve_at = sell.get_datetime("curveSnapshotAt").unwrap();
    assert_eq!(curve_at.timestamp_millis(), 1_800_000_063_000);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn an_unevaluable_position_keeps_its_buy_and_says_why() {
    let db = scratch_database("paperuneval").await;
    let store = MongoPaperStore::new(&db);
    let saved = store.save(&signal(), &unevaluable()).await.unwrap();
    assert_eq!(saved, SaveOutcome::Final);
    let position = only_position(&db).await;
    assert_eq!(position.get_str("status").unwrap(), "unevaluable");
    assert_eq!(position.get_str("exitReason").unwrap(), "unevaluable");
    assert_eq!(
        position.get_str("unevaluableReason").unwrap(),
        "curveComplete"
    );
    assert!(!position.contains_key("exitSolLamports"));
    assert_eq!(count(&db, "papertrades").await, 1);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_final_status_never_changes() {
    let db = scratch_database("paperfinal").await;
    let store = MongoPaperStore::new(&db);
    store.save(&signal(), &closed()).await.unwrap();
    let before = only_position(&db).await;
    for outcome in [open(), unevaluable()] {
        let saved = store.save(&signal(), &outcome).await.unwrap();
        assert_eq!(saved, SaveOutcome::Final);
    }
    assert_eq!(only_position(&db).await, before);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_save_cut_before_the_final_status_is_completed_by_the_next_one() {
    let db = scratch_database("papercrash").await;
    let store = MongoPaperStore::new(&db);
    store.save(&signal(), &closed()).await.unwrap();
    // The state a crash leaves: both trades written, the position still open.
    db.collection::<Document>("paperpositions")
        .update_one(
            doc! {},
            doc! {
                "$set": { "status": "open" },
                "$unset": { "closedAt": "", "exitSolLamports": "", "exitReason": "" },
            },
        )
        .await
        .unwrap();
    store.save(&signal(), &closed()).await.unwrap();
    let position = only_position(&db).await;
    assert_eq!(position.get_str("status").unwrap(), "closed");
    assert_eq!(count(&db, "papertrades").await, 2);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn another_entry_for_the_same_signal_is_refused() {
    let db = scratch_database("paperentry").await;
    let store = MongoPaperStore::new(&db);
    store.save(&signal(), &open()).await.unwrap();
    let before = only_position(&db).await;
    let other = PaperOutcome::Closed {
        entry: fill(SIGNAL_AT + 5, 200_000_000),
        exit: fill(SIGNAL_AT + 65, 150_000_000),
        reason: ExitReason::StopLoss,
        pnl_lamports: -50_000_000,
    };
    let refused = store.save(&signal(), &other).await;
    assert!(matches!(refused, Err(PaperStoreError::EntryChanged(_))));
    assert_eq!(only_position(&db).await, before);
    assert_eq!(count(&db, "papertrades").await, 1);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_position_the_database_refuses_is_rejected_not_retried() {
    let db = empty_database("paperrefused").await;
    db.create_collection("paperpositions")
        .validator(doc! { "never": { "$exists": true } })
        .await
        .unwrap();
    let refused = MongoPaperStore::new(&db).save(&signal(), &open()).await;
    assert!(matches!(refused, Err(PaperStoreError::Rejected(_))));
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn two_signals_on_one_token_are_two_positions() {
    let db = scratch_database("papertwo").await;
    let store = MongoPaperStore::new(&db);
    store.save(&signal(), &open()).await.unwrap();
    let later = PaperSignal {
        at: SIGNAL_AT + 1,
        ..signal()
    };
    store.save(&later, &open()).await.unwrap();
    assert_eq!(count(&db, "paperpositions").await, 2);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn only_the_open_positions_are_given_back_with_their_strategy() {
    let db = scratch_database("paperopen").await;
    let store = MongoPaperStore::new(&db);
    store.save(&signal(), &open()).await.unwrap();
    let ended = PaperSignal {
        at: SIGNAL_AT + 1,
        ..signal()
    };
    store.save(&ended, &closed()).await.unwrap();
    // Not written by this worker: skipped, it must not hide the others.
    db.collection::<Document>("paperpositions")
        .insert_one(doc! { "mint": "bad", "status": "open" })
        .await
        .unwrap();
    let filtered = PaperSignal {
        mint: "filtered".into(),
        strategy: PaperStrategy::Filtered,
        ..signal()
    };
    store.save(&filtered, &open()).await.unwrap();
    assert_eq!(store.open_signals().await.unwrap(), [signal(), filtered]);
    db.drop().await.unwrap();
}

/// From stored snapshots to a closed position, with a restart in the middle.
#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_position_is_simulated_from_the_stored_curve_across_a_restart() {
    let db = scratch_database("paperdesk").await;
    let tokens = db.collection::<Document>("tokens");
    tokens.insert_one(doc! { "mint": MINT }).await.unwrap();
    let writer = MongoSnapshotWriter::new(&db, Duration::from_secs(3_600));
    for (after, sol) in [(1, 0_u64), (30, 15)] {
        let virtual_token_reserves = 1_073_000_000_000_000 / (30 + sol) * 30;
        let state = CurveState {
            virtual_sol_reserves: (30 + sol) * 1_000_000_000,
            virtual_token_reserves,
            real_sol_reserves: sol * 1_000_000_000,
            real_token_reserves: virtual_token_reserves - 279_900_000_000_000,
            complete: false,
        };
        let at = Utc.timestamp_opt(1_800_000_000 + after, 0).unwrap();
        writer.write(MINT, at, &state, false).await.unwrap();
    }

    let config = ValidPaperConfig::default();
    let mut desk = PaperDesk::new(MongoPaperStore::new(&db), config);
    desk.add(signal());
    desk.tick(SIGNAL_AT + 20).await;
    assert_eq!(only_position(&db).await.get_str("status").unwrap(), "open");

    let mut restarted = PaperDesk::new(MongoPaperStore::new(&db), config);
    restarted.tick(SIGNAL_AT + 45).await;
    assert_eq!(restarted.stats().closed, 1);
    let position = only_position(&db).await;
    assert_eq!(position.get_str("exitReason").unwrap(), "takeProfit");
    assert_eq!(count(&db, "papertrades").await, 2);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn the_reader_returns_the_points_of_the_token_in_the_window_in_order() {
    let db = empty_database("paperread").await;
    let tokens = db.collection::<Document>("tokens");
    tokens
        .insert_many([doc! { "mint": MINT }, doc! { "mint": "other" }])
        .await
        .unwrap();
    let writer = MongoSnapshotWriter::new(&db, Duration::from_secs(3_600));
    let state = CurveState {
        virtual_sol_reserves: 30_000_000_000,
        virtual_token_reserves: 1_073_000_000_000_000,
        real_sol_reserves: 0,
        real_token_reserves: 793_100_000_000_000,
        complete: false,
    };
    let at = |millis: i64| -> DateTime<Utc> { Utc.timestamp_millis_opt(millis).unwrap() };
    // Seconds seen by the simulation: 13, 10 (too early), 11, 12, 13, 14 (too late).
    for millis in [12_001, 10_000, 10_001, 12_000, 13_000, 13_001] {
        writer.write(MINT, at(millis), &state, false).await.unwrap();
    }
    writer
        .write("other", at(12_000), &state, false)
        .await
        .unwrap();

    let reader = MongoCurveReader::new(&db);
    let points = reader.points(MINT, 11, 13).await.unwrap();
    let seconds: Vec<u64> = points.iter().map(|point| point.at).collect();
    assert_eq!(seconds, [11, 12, 13, 13]);
    assert!(points.iter().all(|point| point.state == state));
    assert!(reader.points("unknown", 0, 100).await.unwrap().is_empty());
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn each_strategy_has_its_report_over_its_positions_and_it_is_replaced() {
    let db = scratch_database("paperreport").await;
    let store = MongoPaperStore::new(&db);
    let results = MongoPerformanceStore::new(&db);
    let capital = NonZeroU64::new(1_000_000_000).unwrap();
    let now: DateTime<Utc> = Utc.timestamp_opt(1_800_001_000, 0).unwrap();

    let empty = results.refresh(capital, now).await.unwrap();
    assert_eq!(empty.len(), 2);
    assert_eq!(
        (empty[0].closed_positions, empty[0].win_rate_bps),
        (0, None)
    );

    for (mint, outcome) in [("A", open()), ("B", closed()), ("C", unevaluable())] {
        let signal = PaperSignal {
            mint: mint.into(),
            ..signal()
        };
        store.save(&signal, &outcome).await.unwrap();
    }
    db.collection::<Document>("paperpositions")
        .insert_one(doc! { "mint": "bad", "status": "closed" })
        .await
        .unwrap();
    let filtered = PaperSignal {
        mint: "D".into(),
        strategy: PaperStrategy::Filtered,
        ..signal()
    };
    store.save(&filtered, &closed()).await.unwrap();
    // Written before the strategies had a name: one of the baseline's.
    db.collection::<Document>("paperpositions")
        .update_one(doc! { "mint": "B" }, doc! { "$unset": { "strategy": "" } })
        .await
        .unwrap();
    let mut reports = results.refresh(capital, now).await.unwrap();
    let of_filtered: PaperPerformanceDoc = reports.remove(1);
    assert_eq!(
        (
            of_filtered.id.as_str(),
            of_filtered.open_positions,
            of_filtered.closed_positions,
            of_filtered.unreadable_positions,
        ),
        ("filtered", 0, 1, 0)
    );
    let report = reports.remove(0);
    assert_eq!(
        (
            report.open_positions,
            report.closed_positions,
            report.graduated_positions,
            report.unpriced_positions,
            report.unreadable_positions,
        ),
        (1, 1, 1, 0, 1)
    );
    assert_eq!(report.net_pnl_lamports.to_string(), "50000000");
    assert_eq!(report.peak_exposure_lamports.to_string(), "200000000");
    assert_eq!(report.unresolved_lamports.to_string(), "100000000");

    assert_eq!(count(&db, "paperperformances").await, 2);
    let reports = db.collection::<PaperPerformanceDoc>("paperperformances");
    let stored = reports.find_one(doc! { "_id": "baseline" }).await.unwrap();
    assert_eq!(stored, Some(report));
    db.drop().await.unwrap();
}
