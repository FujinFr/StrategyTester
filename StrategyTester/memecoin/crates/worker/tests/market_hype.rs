//! The hype of the market: the price client against a local server, the counts against a real MongoDB
//! (ignored by default, see `tokens_repository.rs`).

mod common;
#[path = "common/http.rs"]
mod local;

use chrono::{DateTime, TimeDelta, TimeZone, Utc};
use common::empty_database;
use local::{http, server};
use memecoin_worker::handlers::refresh_hype;
use memecoin_worker::integrations::hyperliquid::{
    DailyPrices, HyperliquidClient, PriceFailure, SolPrices,
};
use memecoin_worker::models::MarketHypeDoc;
use memecoin_worker::repositories::MongoHypeStore;
use memecoin_worker::services::Aged;
use mongodb::bson::{self, Bson, Document, doc};

fn now() -> DateTime<Utc> {
    Utc.timestamp_opt(1_800_000_000, 0).unwrap()
}

fn before(ago: TimeDelta) -> bson::DateTime {
    bson::DateTime::from_millis((now() - ago).timestamp_millis())
}

async fn daily(answer: String) -> Result<DailyPrices, PriceFailure> {
    let (url, _) = server(vec![answer]).await;
    HyperliquidClient::new(url).unwrap().daily(now()).await
}

#[tokio::test]
async fn the_price_of_sol_is_read_from_the_candles() {
    let end = now().timestamp_millis() + 1;
    let body = format!(r#"[{{"t":0,"T":1,"c":"60.5"}},{{"t":2,"T":{end},"c":"61"}}]"#);
    let expected = DailyPrices {
        today: 61_000_000,
        past: vec![60_500_000],
    };
    assert_eq!(daily(http("200 OK", &body)).await.unwrap(), expected);
}

#[tokio::test]
async fn no_usable_answer_is_a_failure() {
    let refused = daily(http("429 Too Many Requests", "[]")).await;
    assert!(matches!(refused, Err(PriceFailure::Status(429))));
    let page = daily(http("200 OK", "<html>")).await;
    assert!(matches!(page, Err(PriceFailure::Shape)));
}

struct FixedPrices;

impl SolPrices for FixedPrices {
    async fn daily(&self, _: DateTime<Utc>) -> Result<DailyPrices, PriceFailure> {
        Ok(DailyPrices {
            today: 100,
            past: vec![100; 30],
        })
    }
}

struct NoPrice;

impl SolPrices for NoPrice {
    async fn daily(&self, _: DateTime<Utc>) -> Result<DailyPrices, PriceFailure> {
        Err(PriceFailure::Status(503))
    }
}

fn sorted(mut values: Vec<Aged>) -> Vec<(u32, u64)> {
    values.sort_by_key(|value| value.age);
    values
        .iter()
        .map(|value| (value.age, value.value))
        .collect()
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn tokens_are_counted_by_slots_back_from_now() {
    let db = empty_database("hype_creations").await;
    let store = MongoHypeStore::new(&db);
    assert_eq!(sorted(store.creations(now()).await.unwrap()), []);
    let week = TimeDelta::hours(169);
    let tokens = [
        TimeDelta::zero(),
        TimeDelta::milliseconds(299_999),
        TimeDelta::minutes(5),
        week - TimeDelta::milliseconds(1),
        week,                        // too old
        TimeDelta::milliseconds(-1), // after `now`
    ]
    .map(|ago| doc! { "createdAt": before(ago) });
    db.collection::<Document>("tokens")
        .insert_many(tokens)
        .await
        .unwrap();
    assert_eq!(
        sorted(store.creations(now()).await.unwrap()),
        [(0, 2), (1, 1), (2_027, 1)]
    );
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn volumes_are_averaged_over_the_final_verdicts_that_have_one() {
    let db = empty_database("hype_volumes").await;
    let lamports = |text: &str| Bson::Decimal128(text.parse().unwrap());
    let verdict = |minutes: i64, is_final: bool, volume: Bson| {
        doc! {
            "evaluatedAt": before(TimeDelta::minutes(minutes)),
            "isFinal": is_final,
            "measures": { "volumeLamports": volume },
        }
    };
    db.collection::<Document>("tokenassessments")
        .insert_many([
            verdict(1, true, lamports("10")),
            verdict(59, true, lamports("15")),
            verdict(2, true, Bson::Null),
            verdict(3, false, lamports("9000")),
            verdict(60, true, lamports("0")),
            verdict(130, true, Bson::Null),
        ])
        .await
        .unwrap();
    let volumes = MongoHypeStore::new(&db).volumes(now()).await.unwrap();
    // (10 + 15) / 2 = 12.5; the third hour has no measured token: absent, not 0
    assert_eq!(sorted(volumes), [(0, 12), (1, 0)]);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_full_day_of_history_gives_a_score() {
    let db = empty_database("hype_score").await;
    // one token per 5 minutes and one verdict per hour, for the last hour and the 24 before
    let tokens = (0..25 * 12).map(|n| doc! { "createdAt": before(TimeDelta::minutes(5 * n + 2)) });
    db.collection::<Document>("tokens")
        .insert_many(tokens)
        .await
        .unwrap();
    let verdicts = (0..25).map(|n| {
        doc! {
            "evaluatedAt": before(TimeDelta::minutes(60 * n + 30)),
            "isFinal": true,
            "measures": { "volumeLamports": Bson::Decimal128("500".parse().unwrap()) },
        }
    });
    db.collection::<Document>("tokenassessments")
        .insert_many(verdicts)
        .await
        .unwrap();
    let store = MongoHypeStore::new(&db);
    let report = refresh_hype(&store, &FixedPrices, now()).await.unwrap();
    // every measure is exactly as usual: half of the points
    assert_eq!(report.score, Some(50));
    let ratios: Vec<Option<i64>> = report.parts.iter().map(|part| part.ratio_bps).collect();
    assert_eq!(ratios, [Some(10_000); 3]);
    db.drop().await.unwrap();
}

#[tokio::test]
#[ignore = "needs MONGODB_TEST_URI"]
async fn a_report_replaces_the_one_before_and_a_failure_keeps_it() {
    let db = empty_database("hype_report").await;
    let store = MongoHypeStore::new(&db);
    let first = refresh_hype(&store, &FixedPrices, now()).await.unwrap();
    // the price alone is not enough: the two other histories are empty
    assert_eq!((first.score, first.parts.len()), (None, 3));
    assert_eq!(first.parts[0].ratio_bps, Some(10_000));
    let later = now() + TimeDelta::minutes(5);
    let second = refresh_hype(&store, &FixedPrices, later).await.unwrap();
    assert!(refresh_hype(&store, &NoPrice, later).await.is_err());
    let reports = db.collection::<MarketHypeDoc>("markethypes");
    assert_eq!(reports.count_documents(doc! {}).await.unwrap(), 1);
    assert_eq!(reports.find_one(doc! {}).await.unwrap(), Some(second));
    db.drop().await.unwrap();
}
