use std::sync::atomic::{AtomicUsize, Ordering};

use chrono::{DateTime, TimeZone, Utc};
use memecoin_core::CurveState;
use tokio_util::sync::CancellationToken;

use super::*;
use crate::repositories::WriteError;

fn request(n: u32) -> StartRequest {
    StartRequest {
        mint: format!("Mint{n}"),
        address: format!("Curve{n}"),
    }
}

fn snapshot(mint: &str) -> Snapshot {
    Snapshot {
        mint: mint.to_owned(),
        slot: 10,
        captured_at: Utc.with_ymd_and_hms(2026, 12, 18, 10, 0, 0).unwrap(),
        state: CurveState::INITIAL,
    }
}

/// A sink that plays one scripted answer per call; past the script it stores.
struct ScriptedSink {
    calls: AtomicUsize,
    script: Vec<Option<Result<WriteOutcome, &'static str>>>,
}

impl ScriptedSink {
    fn new(script: Vec<Option<Result<WriteOutcome, &'static str>>>) -> Self {
        Self {
            calls: AtomicUsize::new(0),
            script,
        }
    }

    fn calls(&self) -> usize {
        self.calls.load(Ordering::SeqCst)
    }
}

impl SnapshotSink for ScriptedSink {
    async fn write(
        &self,
        _mint: &str,
        _captured_at: DateTime<Utc>,
        _state: &CurveState,
    ) -> Result<WriteOutcome, WriteError> {
        let call = self.calls.fetch_add(1, Ordering::SeqCst);
        match self.script.get(call) {
            // `None` in the script: the database hangs.
            Some(None) => std::future::pending().await,
            Some(Some(Err(message))) => Err(WriteError {
                message: (*message).to_owned(),
            }),
            Some(Some(Ok(outcome))) => Ok(*outcome),
            None => Ok(WriteOutcome::Inserted),
        }
    }
}

const FAST: Duration = Duration::from_millis(50);

// ── TrackerHandle ──────────────────────────────────────────────────────────────────────────

#[test]
fn a_request_is_queued_while_there_is_room() {
    let (handle, mut receiver) = start_channel(2);
    assert!(handle.start(request(1)));
    assert!(handle.start(request(2)));
    assert_eq!(handle.dropped(), 0);
    assert_eq!(receiver.try_recv().unwrap(), request(1));
}

#[test]
fn a_full_queue_loses_the_request_counts_it_and_never_waits() {
    let (handle, mut receiver) = start_channel(1);
    assert!(handle.start(request(1)));
    assert!(!handle.start(request(2)), "the second does not fit");
    assert!(
        !handle.clone().start(request(3)),
        "a clone shares the count"
    );
    assert_eq!(handle.dropped(), 2);
    assert_eq!(receiver.try_recv().unwrap(), request(1));
    assert!(receiver.try_recv().is_err(), "the lost ones never arrive");
}

#[test]
fn a_stopped_feed_loses_the_request_too() {
    let (handle, receiver) = start_channel(4);
    drop(receiver);
    assert!(!handle.start(request(1)));
    assert_eq!(handle.dropped(), 1);
}

#[test]
fn a_zero_capacity_is_raised_to_one_instead_of_panicking() {
    let (handle, _receiver) = start_channel(0);
    assert!(handle.start(request(1)));
}

// ── the writer ─────────────────────────────────────────────────────────────────────────────

#[tokio::test]
async fn a_write_that_blinks_is_retried_and_stored() {
    let sink = ScriptedSink::new(vec![Some(Err("failover")), Some(Err("failover"))]);
    let outcome = write_with_retry(&sink, &snapshot("MintA"), WRITE_TIMEOUT).await;
    assert_eq!(outcome, Ok(WriteOutcome::Inserted));
    assert_eq!(sink.calls(), WRITE_ATTEMPTS);
}

#[tokio::test]
async fn a_write_that_keeps_failing_gives_up_after_the_last_attempt() {
    let sink = ScriptedSink::new(vec![Some(Err("down")); 10]);
    let outcome = write_with_retry(&sink, &snapshot("MintA"), WRITE_TIMEOUT).await;
    assert!(outcome.unwrap_err().contains("down"));
    assert_eq!(sink.calls(), WRITE_ATTEMPTS);
}

#[tokio::test]
async fn an_unknown_token_is_an_answer_and_is_not_retried() {
    let sink = ScriptedSink::new(vec![Some(Ok(WriteOutcome::UnknownToken))]);
    let outcome = write_with_retry(&sink, &snapshot("MintA"), WRITE_TIMEOUT).await;
    assert_eq!(outcome, Ok(WriteOutcome::UnknownToken));
    assert_eq!(sink.calls(), 1);
}

#[tokio::test]
async fn a_database_that_hangs_is_cut_by_the_timeout_on_every_attempt() {
    let sink = ScriptedSink::new(vec![None; 10]);
    let outcome = write_with_retry(&sink, &snapshot("MintA"), FAST).await;
    assert_eq!(outcome, Err("timeout".to_owned()));
    assert_eq!(sink.calls(), WRITE_ATTEMPTS);
}

#[tokio::test]
async fn the_writer_counts_each_outcome_and_stops_when_the_queue_is_closed() {
    let sink = Arc::new(ScriptedSink::new(vec![
        Some(Ok(WriteOutcome::Inserted)),
        Some(Ok(WriteOutcome::Duplicate)),
        Some(Ok(WriteOutcome::UnknownToken)),
        Some(Err("down")),
        Some(Err("down")),
        Some(Err("down")),
    ]));
    let (writes, queue) = mpsc::channel(8);
    for mint in ["A", "B", "C", "D"] {
        writes.send(snapshot(mint)).await.unwrap();
    }
    drop(writes);

    let stats = run_writer(sink, queue, WRITE_TIMEOUT, CancellationToken::new()).await;

    assert_eq!(
        stats,
        WriterStats {
            inserted: 1,
            duplicate: 1,
            unknown_token: 1,
            failed: 1
        }
    );
}

#[tokio::test]
async fn a_writer_that_does_not_finish_is_stopped_and_keeps_what_it_counted() {
    // The first snapshot is stored, the second hangs the database for ever.
    let sink = Arc::new(ScriptedSink::new(vec![
        Some(Ok(WriteOutcome::Inserted)),
        None,
    ]));
    let (writes, queue) = mpsc::channel(8);
    writes.send(snapshot("A")).await.unwrap();
    writes.send(snapshot("B")).await.unwrap();
    let stop = CancellationToken::new();
    let writer = tokio::spawn(run_writer(sink, queue, WRITE_TIMEOUT, stop.clone()));
    drop(writes);

    let started = tokio::time::Instant::now();
    let stats = drain(writer, &stop, FAST).await;

    assert_eq!(
        stats,
        WriterStats {
            inserted: 1,
            ..WriterStats::default()
        },
        "the report keeps the snapshot stored before the hang"
    );
    assert!(started.elapsed() < Duration::from_secs(2));
}

#[tokio::test]
async fn a_lost_answer_is_retried_and_comes_back_as_a_duplicate() {
    // The first try went through but its answer was lost: the retry finds it already stored.
    let sink = ScriptedSink::new(vec![
        Some(Err("lost answer")),
        Some(Ok(WriteOutcome::Duplicate)),
    ]);
    let outcome = write_with_retry(&sink, &snapshot("MintA"), WRITE_TIMEOUT).await;
    assert_eq!(outcome, Ok(WriteOutcome::Duplicate));
    assert_eq!(sink.calls(), 2);
}

#[test]
fn from_settings_keeps_the_operators_values_and_the_production_limits() {
    let settings = SnapshotSettings {
        helius_ws_url: Secret::new("wss://helius.example/?api-key=KEY".to_owned()),
        window: Duration::from_secs(300),
        degraded_window: Duration::from_secs(60),
        max_live: 42,
        monthly_credits: 1_000_000,
        budget_percent: 80,
    };
    let config = FeedConfig::from_settings(&settings);
    assert_eq!(config.url.expose(), settings.helius_ws_url.expose());
    assert_eq!(config.window, Duration::from_secs(300));
    assert_eq!(config.max_live, 42);
    assert_eq!(config.write_queue, WRITE_QUEUE);
    assert_eq!(config.write_timeout, WRITE_TIMEOUT);
    assert_eq!(config.drain_timeout, DRAIN_TIMEOUT);
}
