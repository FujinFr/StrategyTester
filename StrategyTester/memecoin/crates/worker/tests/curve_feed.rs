//! The curve feed against a fake Helius server on 127.0.0.1: no internet, no database.

mod common;

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use chrono::Utc;
use common::helius::{FakeHelius, HeliusOptions, curve_account, curve_state, notification};
use common::helius::{feed_config, request};
use common::snapshots::FakeSnapshotSink;
use common::{address, wait_until};
use memecoin_worker::handlers::{
    FeedConfig, FeedReport, TrackerHandle, run_curve_feed, start_channel,
};
use serde_json::Value;
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;

/// The feed running on its own task, with its fake server and its fake storage.
struct Feed {
    server: FakeHelius,
    handle: TrackerHandle,
    sink: FakeSnapshotSink,
    cancel: CancellationToken,
    task: JoinHandle<FeedReport>,
}

impl Feed {
    async fn start() -> Self {
        Self::start_with(
            HeliusOptions::default(),
            FakeSnapshotSink::default(),
            |_| {},
        )
        .await
    }

    async fn start_with(
        options: HeliusOptions,
        sink: FakeSnapshotSink,
        tweak: impl FnOnce(&mut FeedConfig),
    ) -> Self {
        let server = FakeHelius::start(options).await;
        let mut config = feed_config(server.url());
        tweak(&mut config);
        let (handle, requests) = start_channel(16);
        let cancel = CancellationToken::new();
        let task = {
            let (sink, cancel) = (Arc::new(sink.clone()), cancel.clone());
            tokio::spawn(async move { run_curve_feed(&config, sink, requests, &cancel).await })
        };
        Self {
            server,
            handle,
            sink,
            cancel,
            task,
        }
    }

    fn follow(&self, n: u32) {
        assert!(self.handle.start(request(n)));
    }

    /// Asks the feed to stop and returns what it reports.
    async fn stop(self) -> FeedReport {
        self.cancel.cancel();
        tokio::time::timeout(Duration::from_secs(5), self.task)
            .await
            .expect("the feed must stop within 5 s of the cancellation")
            .unwrap()
    }
}

#[tokio::test]
async fn a_followed_curve_is_subscribed_then_each_new_state_is_written() {
    let feed = Feed::start().await;
    feed.follow(1);
    let subscription = feed.server.wait_subscription(&address(1)).await;

    feed.server
        .push(notification(subscription, 10, &curve_account(1_000, false)));
    wait_until(|| feed.sink.count() == 1).await;
    feed.server
        .push(notification(subscription, 11, &curve_account(2_000, false)));
    wait_until(|| feed.sink.count() == 2).await;
    let writes = feed.sink.writes.lock().unwrap().clone();
    let report = feed.stop().await;

    assert_eq!(writes[0].0, address(101), "stored under the mint");
    assert_eq!(writes[0].2, curve_state(1_000, false));
    assert_eq!(writes[1].2, curve_state(2_000, false));
    let age = Utc::now() - writes[0].1;
    assert!(
        age.num_seconds() < 10 && age.num_milliseconds() >= 0,
        "captured_at is the instant of reception, as a UTC instant: {age}"
    );
    assert_eq!(report.writer.inserted, 2);
    assert_eq!(report.tracker.written, 2);
}

#[tokio::test]
async fn an_unchanged_state_is_not_written_again() {
    let feed = Feed::start().await;
    feed.follow(1);
    let subscription = feed.server.wait_subscription(&address(1)).await;

    for (slot, tokens) in [(10, 1_000), (11, 1_000), (12, 2_000)] {
        feed.server.push(notification(
            subscription,
            slot,
            &curve_account(tokens, false),
        ));
    }
    wait_until(|| feed.sink.count() == 2).await;
    let states = feed.sink.states();
    let report = feed.stop().await;

    assert_eq!(
        states,
        vec![curve_state(1_000, false), curve_state(2_000, false)]
    );
    assert_eq!(report.tracker.unchanged, 1);
}

#[tokio::test]
async fn a_quiet_curve_is_written_again_thanks_to_the_answers_to_the_pings() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::default(), |c| {
        c.repeat_after = Duration::from_millis(100);
        c.ping_every = Duration::from_millis(50);
    })
    .await;
    feed.follow(1);
    let subscription = feed.server.wait_subscription(&address(1)).await;
    feed.server
        .push(notification(subscription, 10, &curve_account(1_000, false)));

    wait_until(|| feed.sink.count() >= 2).await;
    let writes = feed.sink.writes.lock().unwrap().clone();
    let report = feed.stop().await;

    assert_eq!(
        (writes[0].2, writes[0].3),
        (curve_state(1_000, false), false)
    );
    assert_eq!(
        (writes[1].2, writes[1].3),
        (curve_state(1_000, false), true)
    );
    assert!(writes[1].1 > writes[0].1);
    assert_eq!(report.tracker.written, 1);
}

#[tokio::test]
async fn the_end_of_the_window_unsubscribes() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::default(), |c| {
        c.window = Duration::from_millis(300);
    })
    .await;
    feed.follow(1);
    let subscription = feed.server.wait_subscription(&address(1)).await;

    feed.server.wait_unsubscribed(subscription).await;
    let methods = feed.server.methods();
    let report = feed.stop().await;

    assert_eq!(methods, ["accountSubscribe", "accountUnsubscribe"]);
    assert_eq!(report.tracker.expired, 1);
}

#[tokio::test]
async fn a_finished_curve_is_written_then_unsubscribed() {
    let feed = Feed::start().await;
    feed.follow(1);
    let subscription = feed.server.wait_subscription(&address(1)).await;

    feed.server
        .push(notification(subscription, 10, &curve_account(500, true)));
    feed.server.wait_unsubscribed(subscription).await;
    wait_until(|| feed.sink.count() == 1).await;
    let states = feed.sink.states();
    let report = feed.stop().await;

    assert!(states[0].complete);
    assert_eq!(report.tracker.completed, 1);
}

#[tokio::test]
async fn invalid_params_is_final_and_the_session_goes_on() {
    let refused = HeliusOptions {
        refuse: HashMap::from([(address(1), -32602)]),
    };
    let feed = Feed::start_with(refused, FakeSnapshotSink::default(), |_| {}).await;
    feed.follow(1);
    feed.follow(2);
    let healthy = feed.server.wait_subscription(&address(2)).await;

    // The error of token 1 was sent before the ack of token 2: once token 2's notification is
    // written, the error was read.
    feed.server
        .push(notification(healthy, 10, &curve_account(1_000, false)));
    wait_until(|| feed.sink.count() == 1).await;
    let (subscribes, refusals) = (
        feed.server.count_of("accountSubscribe"),
        feed.server.refused(),
    );
    let report = feed.stop().await;

    assert_eq!((subscribes, refusals), (2, 1), "token 1 is asked for once");
    assert_eq!(report.tracker.subscribe_refused, 1);
    assert_eq!(report.tracker.subscribe_retried, 0);
}

#[tokio::test]
async fn any_other_error_is_retried_twice_then_given_up() {
    let refused = HeliusOptions {
        refuse: HashMap::from([(address(1), -32603)]),
    };
    let feed = Feed::start_with(refused, FakeSnapshotSink::default(), |_| {}).await;
    feed.follow(1);
    wait_until(|| feed.server.refused() == 3).await;
    // Sent after the third error: once it is written, that error was read.
    feed.follow(2);
    let healthy = feed.server.wait_subscription(&address(2)).await;
    feed.server
        .push(notification(healthy, 10, &curve_account(1_000, false)));
    wait_until(|| feed.sink.count() == 1).await;
    let report = feed.stop().await;

    assert_eq!(report.tracker.subscribe_retried, 2);
    assert_eq!(report.tracker.subscribe_refused, 1);
}

#[tokio::test]
async fn an_unreadable_frame_is_counted_and_the_session_goes_on() {
    let feed = Feed::start().await;
    feed.follow(1);
    let subscription = feed.server.wait_subscription(&address(1)).await;

    feed.server.push("not json at all");
    feed.server
        .push(r#"{"jsonrpc":"2.0","method":"somethingElse","params":{}}"#);
    feed.server
        .push(notification(subscription, 10, &curve_account(1_000, false)));
    wait_until(|| feed.sink.count() == 1).await;
    let report = feed.stop().await;

    assert_eq!(report.feed.unreadable_frames, 2);
}

#[tokio::test]
async fn cancelling_unsubscribes_what_is_live_and_stops_in_under_a_second() {
    let feed = Feed::start().await;
    feed.follow(1);
    let subscription = feed.server.wait_subscription(&address(1)).await;
    assert!(feed.server.unsubscribed().is_empty());

    let started = tokio::time::Instant::now();
    let (cancel, task, server) = (feed.cancel.clone(), feed.task, feed.server);
    cancel.cancel();
    let report = tokio::time::timeout(Duration::from_secs(5), task)
        .await
        .expect("the feed must stop")
        .unwrap();
    let elapsed = started.elapsed();
    server.wait_unsubscribed(subscription).await;

    assert!(elapsed < Duration::from_secs(1), "stopped in {elapsed:?}");
    assert_eq!(report.tracker.shut_down, 1);
}

#[tokio::test]
async fn a_slow_database_never_stops_the_reading() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::gated(), |_| {}).await;
    feed.follow(1);
    let subscription = feed.server.wait_subscription(&address(1)).await;

    // The write is held by the database; the finished curve is still read and unsubscribed.
    feed.server
        .push(notification(subscription, 10, &curve_account(500, true)));
    feed.server.wait_unsubscribed(subscription).await;
    assert_eq!(feed.sink.count(), 0, "the database has not answered yet");

    feed.sink.open();
    wait_until(|| feed.sink.count() == 1).await;
    let report = feed.stop().await;

    assert_eq!(report.writer.inserted, 1);
    assert_eq!(report.feed.writes_dropped, 0);
}

#[tokio::test]
async fn a_full_write_queue_loses_snapshots_and_counts_them() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::gated(), |c| {
        c.write_queue = 1;
    })
    .await;
    feed.follow(1);
    let subscription = feed.server.wait_subscription(&address(1)).await;

    // Five new states, then the finished curve (a sentinel: its unsubscribe proves that every
    // frame before it was read). The held writer takes one, the queue keeps one.
    for (slot, tokens) in (10..15).zip(1_000..) {
        feed.server.push(notification(
            subscription,
            slot,
            &curve_account(tokens, false),
        ));
    }
    feed.server
        .push(notification(subscription, 20, &curve_account(9_999, true)));
    feed.server.wait_unsubscribed(subscription).await;
    feed.sink.open();
    let report = feed.stop().await;

    assert!(report.feed.writes_dropped >= 4, "{report:?}");
    assert_eq!(
        report.feed.writes_dropped + report.writer.inserted,
        6,
        "every snapshot is either stored or counted as lost: {report:?}"
    );
}

#[tokio::test]
async fn a_database_that_never_answers_does_not_hold_the_stop() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::gated(), |c| {
        c.drain_timeout = Duration::from_millis(200);
    })
    .await;
    feed.follow(1);
    let subscription = feed.server.wait_subscription(&address(1)).await;
    feed.server
        .push(notification(subscription, 10, &curve_account(500, true)));
    feed.server.wait_unsubscribed(subscription).await;

    let started = tokio::time::Instant::now();
    feed.stop().await;

    assert!(started.elapsed() < Duration::from_secs(2));
}

#[tokio::test]
async fn only_subscriptions_and_unsubscriptions_are_ever_sent() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::default(), |c| {
        c.window = Duration::from_millis(600);
    })
    .await;
    feed.follow(1);
    feed.follow(2);
    let (first, second) = (
        feed.server.wait_subscription(&address(1)).await,
        feed.server.wait_subscription(&address(2)).await,
    );
    feed.server
        .push(notification(first, 10, &curve_account(500, true))); // completes: unsubscribed
    feed.server.wait_unsubscribed(first).await;
    feed.server.wait_unsubscribed(second).await; // window end
    // Far from its own window end: only the stop can unsubscribe this one.
    feed.follow(3);
    let third = feed.server.wait_subscription(&address(3)).await;
    let (cancel, task, server) = (feed.cancel.clone(), feed.task, feed.server);
    cancel.cancel();
    let report = tokio::time::timeout(Duration::from_secs(5), task)
        .await
        .unwrap()
        .unwrap();
    server.wait_unsubscribed(third).await;

    assert_eq!(report.tracker.shut_down, 1, "{report:?}");
    assert_eq!(report.tracker.expired, 1, "{report:?}");
    let frames = server.received();
    assert_eq!(frames.len(), 6, "{frames:?}");
    for frame in &frames {
        let request: Value = serde_json::from_str(frame).unwrap();
        let method = request["method"].as_str().unwrap();
        assert!(
            matches!(method, "accountSubscribe" | "accountUnsubscribe"),
            "unexpected method {method}"
        );
        assert_eq!(request["jsonrpc"], "2.0");
    }
    assert_eq!(server.count_of("accountSubscribe"), 3);
    assert_eq!(server.count_of("accountUnsubscribe"), 3);
}

#[tokio::test]
async fn without_any_handle_left_the_feed_keeps_serving_until_it_is_stopped() {
    let feed = Feed::start().await;
    feed.follow(1);
    let subscription = feed.server.wait_subscription(&address(1)).await;
    let Feed {
        server,
        handle,
        sink,
        cancel,
        task,
    } = feed;
    drop(handle); // the ingestion is gone: no token will ever be requested again

    server.push(notification(subscription, 10, &curve_account(1_000, false)));
    wait_until(|| sink.count() == 1).await;
    cancel.cancel();
    let report = tokio::time::timeout(Duration::from_secs(5), task)
        .await
        .expect("the feed must still stop on the cancellation")
        .unwrap();

    assert_eq!(report.tracker.shut_down, 1);
    server.wait_unsubscribed(subscription).await;
}

// ── resilience ─────────────────────────────────────────────────────────────────────────────

#[tokio::test]
async fn after_a_cut_the_live_tokens_are_subscribed_again_and_still_written() {
    let feed = Feed::start().await;
    feed.follow(1);
    let first = feed.server.wait_subscription(&address(1)).await;
    feed.server
        .push(notification(first, 10, &curve_account(1_000, false)));
    wait_until(|| feed.sink.count() == 1).await;

    feed.server.close();
    let second = feed.server.wait_resubscription(&address(1), first).await;
    // Helius repeats the current state on a new subscription: same state, not written twice.
    feed.server
        .push(notification(second, 11, &curve_account(1_000, false)));
    feed.server
        .push(notification(second, 12, &curve_account(2_000, false)));
    wait_until(|| feed.sink.count() == 2).await;
    let states = feed.sink.states();
    let report = feed.stop().await;

    assert_eq!(
        states,
        [curve_state(1_000, false), curve_state(2_000, false)]
    );
    assert_eq!(report.feed.connections, 2);
    assert_eq!(report.tracker.started, 1, "the token was not forgotten");
    assert_eq!(report.writer.inserted, 2);
}

#[tokio::test]
async fn a_token_that_expired_during_the_cut_is_not_subscribed_again() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::default(), |c| {
        c.window = Duration::from_millis(400);
        c.reconnect_min = Duration::from_millis(700);
        c.reconnect_max = Duration::from_millis(700);
    })
    .await;
    feed.follow(1);
    feed.server.wait_subscription(&address(1)).await;

    feed.server.close();
    wait_until(|| feed.server.connections() == 2).await;
    feed.follow(2);
    feed.server.wait_subscription(&address(2)).await;
    let subscribes = feed.server.count_of("accountSubscribe");
    let report = feed.stop().await;

    assert_eq!(subscribes, 2, "once each");
    assert_eq!(report.tracker.expired, 1);
}

#[tokio::test]
async fn a_token_that_expires_during_the_cut_makes_room_for_a_new_one() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::default(), |c| {
        c.max_live = 1;
        c.window = Duration::from_millis(300);
        c.reconnect_min = Duration::from_millis(900);
        c.reconnect_max = Duration::from_millis(900);
    })
    .await;
    feed.follow(1);
    feed.server.wait_subscription(&address(1)).await;
    feed.server.close();
    tokio::time::sleep(Duration::from_millis(600)).await;

    feed.follow(2);
    tokio::time::sleep(Duration::from_millis(50)).await;
    assert_eq!(feed.server.connections(), 1, "still offline");
    let report = feed.stop().await;

    assert_eq!(report.tracker.started, 2);
    assert_eq!(report.tracker.over_capacity, 0);
}

#[tokio::test]
async fn a_server_that_goes_silent_is_noticed_by_the_ping() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::default(), |c| {
        c.ping_every = Duration::from_millis(100);
        c.pong_timeout = Duration::from_millis(300);
    })
    .await;
    feed.follow(1);
    let first = feed.server.wait_subscription(&address(1)).await;

    feed.server.freeze();
    feed.server.wait_resubscription(&address(1), first).await;
    let report = feed.stop().await;

    assert_eq!(report.feed.connections, 2);
}

#[tokio::test]
async fn a_quiet_server_that_answers_the_pings_keeps_its_connection() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::default(), |c| {
        c.ping_every = Duration::from_millis(50);
        c.pong_timeout = Duration::from_secs(2);
    })
    .await;

    wait_until(|| feed.server.pings() >= 5).await;
    let connections = feed.server.connections();
    let report = feed.stop().await;

    assert_eq!(connections, 1);
    assert_eq!(report.feed.connections, 1);
}

#[tokio::test]
async fn a_token_asked_for_while_offline_is_subscribed_at_the_next_connection() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::default(), |c| {
        c.reconnect_min = Duration::from_millis(500);
        c.reconnect_max = Duration::from_millis(500);
    })
    .await;
    wait_until(|| feed.server.connections() == 1).await;
    feed.server.close();
    tokio::time::sleep(Duration::from_millis(100)).await;
    // More than the request queue holds (16): they are taken while waiting, not at the end of it.
    for n in 1..=10 {
        feed.follow(n);
    }
    tokio::time::sleep(Duration::from_millis(100)).await;
    for n in 11..=20 {
        feed.follow(n);
    }
    assert_eq!(feed.server.connections(), 1, "still offline");

    feed.server.wait_subscription(&address(1)).await;
    let report = feed.stop().await;

    assert_eq!(report.tracker.started, 10, "max_live");
    assert_eq!(report.tracker.over_capacity, 10);
}

#[tokio::test]
async fn an_unreachable_server_is_retried_until_it_answers() {
    // The port is reserved, then released: nothing listens there for now.
    let reserved = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = reserved.local_addr().unwrap();
    drop(reserved);
    let (handle, requests) = start_channel(4);
    let config = feed_config(format!("ws://{addr}"));
    let cancel = CancellationToken::new();
    let task = {
        let cancel = cancel.clone();
        tokio::spawn(async move {
            run_curve_feed(
                &config,
                Arc::new(FakeSnapshotSink::default()),
                requests,
                &cancel,
            )
            .await
        })
    };
    assert!(handle.start(request(1)));
    tokio::time::sleep(Duration::from_millis(200)).await;
    assert!(!task.is_finished(), "a refused connection ends nothing");

    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    let server = FakeHelius::on(listener, HeliusOptions::default());
    server.wait_subscription(&address(1)).await;
    cancel.cancel();
    let report = task.await.unwrap();

    assert_eq!(report.feed.connections, 1, "only the successful one counts");
}

#[tokio::test]
async fn cancelling_during_the_reconnection_wait_stops_at_once() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::default(), |c| {
        c.reconnect_min = Duration::from_secs(60);
        c.reconnect_max = Duration::from_secs(60);
    })
    .await;
    feed.follow(1);
    feed.server.wait_subscription(&address(1)).await;
    feed.server.close();
    tokio::time::sleep(Duration::from_millis(100)).await;

    let started = tokio::time::Instant::now();
    let report = feed.stop().await;

    assert!(started.elapsed() < Duration::from_secs(1));
    assert_eq!(report.tracker.shut_down, 1, "followed until the stop");
}

#[tokio::test]
async fn past_the_budget_new_tokens_get_the_shorter_window() {
    let feed = Feed::start_with(HeliusOptions::default(), FakeSnapshotSink::default(), |c| {
        // One credit pays for 50 000 bytes.
        c.monthly_credits = 1;
        c.budget_percent = 1;
        c.degraded_window = Duration::from_millis(200);
    })
    .await;
    feed.follow(1);
    let first = feed.server.wait_subscription(&address(1)).await;
    // 1 % of 50 000 bytes is 500: one notification (about 560 bytes) and its ack are over the whole month's
    // share, whatever the day the test runs.
    feed.server
        .push(notification(first, 10, &curve_account(1_000, false)));
    wait_until(|| feed.sink.count() == 1).await;

    feed.follow(2);
    let second = feed.server.wait_subscription(&address(2)).await;
    feed.server.wait_unsubscribed(second).await;
    let unsubscribed = feed.server.unsubscribed();
    let report = feed.stop().await;

    assert!(
        !unsubscribed.contains(&first),
        "a token already followed keeps the window it started with"
    );
    assert_eq!(report.tracker.expired, 1);
    assert!(report.feed.bytes > 500, "{report:?}");
}
