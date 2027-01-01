//! The ingestion wired to the curve feed: a fake PumpPortal, a fake Helius, no database.

mod common;

use std::sync::Arc;
use std::time::Duration;

use common::helius::{FakeHelius, HeliusOptions, curve_account, feed_config, notification};
use common::snapshots::FakeSnapshotSink;
use common::{FakeSink, Script, address, config_for, create_event, fake_server, wait_until};
use memecoin_worker::handlers::{FeedReport, ingest_and_follow, start_channel};
use memecoin_worker::integrations::pumpfun::curve_address;
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;

/// The bonding curve of token `n`.
fn curve(n: u32) -> String {
    curve_address(&address(n)).unwrap()
}

fn event_without_curve(n: u32) -> String {
    create_event(n).replace(r#""pool":"pump""#, r#""pool":"bonk""#)
}

struct Worker {
    helius: FakeHelius,
    tokens: FakeSink,
    snapshots: FakeSnapshotSink,
    cancel: CancellationToken,
    task: JoinHandle<Option<FeedReport>>,
}

impl Worker {
    /// `known` are tokens already stored before the start.
    async fn start(events: Vec<String>, known: &[String]) -> Self {
        let (addr, _) = fake_server(vec![Script::SendAndHold(events)]).await;
        let helius = FakeHelius::start(HeliusOptions::default()).await;
        let (tokens, snapshots) = (FakeSink::default(), FakeSnapshotSink::default());
        for text in known {
            store(&tokens, text).await;
        }
        let cancel = CancellationToken::new();
        let task = {
            let (feed, tokens, cancel) =
                (feed_config(helius.url()), tokens.clone(), cancel.clone());
            let snapshots = Arc::new(snapshots.clone());
            tokio::spawn(async move {
                ingest_and_follow(
                    &config_for(addr),
                    tokens,
                    feed,
                    snapshots,
                    start_channel(16),
                    &cancel,
                )
                .await
            })
        };
        Self {
            helius,
            tokens,
            snapshots,
            cancel,
            task,
        }
    }

    async fn stop(self) -> FeedReport {
        self.cancel.cancel();
        tokio::time::timeout(Duration::from_secs(5), self.task)
            .await
            .expect("both loops must stop within 5 s")
            .unwrap()
            .expect("the feed must report")
    }
}

async fn store(tokens: &FakeSink, text: &str) {
    use memecoin_worker::integrations::pumpportal::parse_new_token;
    use memecoin_worker::repositories::TokenSink;
    let event = parse_new_token(text).unwrap();
    tokens.record(&event, chrono::Utc::now()).await.unwrap();
}

#[tokio::test]
async fn a_new_token_is_stored_then_its_curve_is_followed_and_written() {
    let worker = Worker::start(vec![create_event(1)], &[]).await;

    // Subscribed on the CURVE address; the snapshot is filed under the MINT.
    let subscription = worker.helius.wait_subscription(&curve(1)).await;
    assert_eq!(worker.tokens.count(), 1, "stored before it is followed");
    worker
        .helius
        .push(notification(subscription, 10, &curve_account(1_000, false)));
    wait_until(|| worker.snapshots.count() == 1).await;
    let mint = worker.snapshots.writes.lock().unwrap()[0].0.clone();
    let report = worker.stop().await;

    assert_eq!(mint, address(1));
    assert_eq!(report.writer.inserted, 1);
    assert_eq!(report.tracker.shut_down, 1);
}

#[tokio::test]
async fn a_known_token_and_a_token_without_curve_are_not_followed() {
    let events = vec![
        create_event(1),        // known before the start
        event_without_curve(2), // another launchpad: stored only
        create_event(3),
        create_event(3), // the same event again
        create_event(4), // sentinel: once followed, everything before it was handled
    ];
    let worker = Worker::start(events, &[create_event(1)]).await;

    worker.helius.wait_subscription(&curve(3)).await;
    worker.helius.wait_subscription(&curve(4)).await;
    assert_eq!(worker.tokens.count(), 4);
    assert_eq!(worker.helius.count_of("accountSubscribe"), 2);
    let report = worker.stop().await;

    assert_eq!(report.tracker.started, 2);
}

#[tokio::test]
async fn a_dead_helius_never_stops_the_storing_of_tokens() {
    let closed_port = std::net::TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap();
    let events = (1..=3).map(create_event).collect();
    let (addr, _) = fake_server(vec![Script::SendAndHold(events)]).await;
    let (tokens, cancel) = (FakeSink::default(), CancellationToken::new());
    let task = {
        let (tokens, cancel) = (tokens.clone(), cancel.clone());
        let feed = feed_config(format!("ws://{closed_port}"));
        let snapshots = Arc::new(FakeSnapshotSink::default());
        tokio::spawn(async move {
            ingest_and_follow(
                &config_for(addr),
                tokens,
                feed,
                snapshots,
                start_channel(16),
                &cancel,
            )
            .await
        })
    };

    wait_until(|| tokens.count() == 3).await;
    cancel.cancel();
    let report = tokio::time::timeout(Duration::from_secs(5), task)
        .await
        .expect("both loops must stop within 5 s")
        .unwrap()
        .expect("the feed must report");

    assert_eq!(report.feed.connections, 0);
}
