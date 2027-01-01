use std::sync::atomic::{AtomicUsize, Ordering};

use chrono::{DateTime, TimeDelta, Utc};
use memecoin_core::CurveState;

use super::*;

fn snapshot(mint: &str) -> Snapshot {
    captured(mint, 0)
}

fn captured(mint: &str, seconds_ago: i64) -> Snapshot {
    Snapshot {
        mint: mint.to_owned(),
        slot: 10,
        captured_at: Utc::now() - TimeDelta::seconds(seconds_ago),
        state: CurveState::INITIAL,
        is_repeat: false,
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
        _is_repeat: bool,
    ) -> Result<WriteOutcome, WriteError> {
        let call = self.calls.fetch_add(1, Ordering::SeqCst);
        match self.script.get(call) {
            // `None` in the script: the database hangs.
            Some(None) => std::future::pending().await,
            Some(Some(Err(REFUSED))) => Err(WriteError::rejected(REFUSED)),
            Some(Some(Err(message))) => Err(WriteError::transient(*message)),
            Some(Some(Ok(outcome))) => Ok(*outcome),
            None => Ok(WriteOutcome::Inserted),
        }
    }
}

/// The scripted error that means "this document is refused" (any other text: the database fails).
const REFUSED: &str = "document failed validation";
const FAST: Duration = Duration::from_millis(50);

#[tokio::test]
async fn a_write_that_blinks_is_retried_and_stored() {
    let sink = ScriptedSink::new(vec![Some(Err("failover")), Some(Err("failover"))]);
    let outcome = write_with_retry(&sink, &snapshot("MintA"), WRITE_TIMEOUT).await;
    assert_eq!(outcome.unwrap(), WriteOutcome::Inserted);
    assert_eq!(sink.calls(), WRITE_ATTEMPTS);
}

#[tokio::test]
async fn a_write_that_keeps_failing_gives_up_after_the_last_attempt() {
    let sink = ScriptedSink::new(vec![Some(Err("down")); 10]);
    let outcome = write_with_retry(&sink, &snapshot("MintA"), WRITE_TIMEOUT).await;
    assert!(outcome.unwrap_err().message.contains("down"));
    assert_eq!(sink.calls(), WRITE_ATTEMPTS);
}

#[tokio::test]
async fn an_unknown_token_is_an_answer_and_is_not_retried() {
    let sink = ScriptedSink::new(vec![Some(Ok(WriteOutcome::UnknownToken))]);
    let outcome = write_with_retry(&sink, &snapshot("MintA"), WRITE_TIMEOUT).await;
    assert_eq!(outcome.unwrap(), WriteOutcome::UnknownToken);
    assert_eq!(sink.calls(), 1);
}

#[tokio::test]
async fn a_database_that_hangs_is_cut_by_the_timeout_on_every_attempt() {
    let sink = ScriptedSink::new(vec![None; 10]);
    let outcome = write_with_retry(&sink, &snapshot("MintA"), FAST).await;
    assert!(outcome.unwrap_err().message.contains("timeout"));
    assert_eq!(sink.calls(), WRITE_ATTEMPTS);
}

#[tokio::test]
async fn a_refused_snapshot_is_not_retried() {
    let sink = ScriptedSink::new(vec![Some(Err(REFUSED)); 10]);
    let outcome = write_with_retry(&sink, &snapshot("MintA"), WRITE_TIMEOUT).await;
    assert!(!outcome.unwrap_err().transient);
    assert_eq!(sink.calls(), 1);
}

#[tokio::test]
async fn the_writer_counts_each_outcome_and_stops_when_the_queue_is_closed() {
    let sink = Arc::new(ScriptedSink::new(vec![
        Some(Ok(WriteOutcome::Inserted)),
        Some(Ok(WriteOutcome::Duplicate)),
        Some(Ok(WriteOutcome::UnknownToken)),
        Some(Err(REFUSED)),
        Some(Err("down")),
        Some(Err("down")),
        Some(Err("down")),
    ]));
    let writer = SnapshotWriter::spawn(sink, 8, WRITE_TIMEOUT);
    for mint in ["A", "B", "C", "D", "E"] {
        writer.try_queue(snapshot(mint)).unwrap();
    }

    let stats = writer.finish(WRITE_TIMEOUT).await;

    assert_eq!(
        stats,
        WriterStats {
            inserted: 1,
            late: 0,
            duplicate: 1,
            unknown_token: 1,
            refused: 1,
            failed: 1,
            lost_at_stop: 0,
        }
    );
}

#[tokio::test]
async fn a_snapshot_stored_later_than_the_paper_simulation_waits_is_counted() {
    let sink = Arc::new(ScriptedSink::new(vec![
        Some(Ok(WriteOutcome::Inserted)),
        Some(Ok(WriteOutcome::Inserted)),
        // stored by an earlier try: when is not known
        Some(Ok(WriteOutcome::Duplicate)),
    ]));
    let writer = SnapshotWriter::spawn(sink, 8, WRITE_TIMEOUT);
    for (mint, seconds_ago) in [("A", 5), ("B", 15), ("C", 15)] {
        writer.try_queue(captured(mint, seconds_ago)).unwrap();
    }
    let stats = writer.finish(WRITE_TIMEOUT).await;
    assert_eq!((stats.inserted, stats.late, stats.duplicate), (2, 1, 1));
}

#[tokio::test]
async fn the_count_is_readable_while_the_writer_runs() {
    let writer = SnapshotWriter::spawn(Arc::new(ScriptedSink::new(vec![])), 8, WRITE_TIMEOUT);
    writer.try_queue(snapshot("A")).unwrap();
    let mut stats = writer.stats.clone();
    timeout(WRITE_TIMEOUT, stats.wait_for(|stats| stats.inserted == 1))
        .await
        .expect("published after each write, not at the end")
        .unwrap();
    assert_eq!(writer.stats().inserted, 1);
}

#[tokio::test]
async fn a_writer_that_does_not_finish_is_stopped_and_keeps_what_it_counted() {
    // The first snapshot is stored, the second hangs the database for ever.
    let sink = Arc::new(ScriptedSink::new(vec![
        Some(Ok(WriteOutcome::Inserted)),
        None,
    ]));
    let writer = SnapshotWriter::spawn(sink, 8, WRITE_TIMEOUT);
    writer.try_queue(snapshot("A")).unwrap();
    writer.try_queue(snapshot("B")).unwrap();
    writer.try_queue(snapshot("C")).unwrap();

    let started = tokio::time::Instant::now();
    let stats = writer.finish(FAST).await;

    assert_eq!(
        stats,
        WriterStats {
            inserted: 1,
            lost_at_stop: 2,
            ..WriterStats::default()
        },
        "the one stored before the hang, the hung one and the queued one"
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
    assert_eq!(outcome.unwrap(), WriteOutcome::Duplicate);
    assert_eq!(sink.calls(), 2);
}

#[tokio::test]
async fn a_repeat_never_takes_the_last_places_of_the_queue() {
    let sink = Arc::new(ScriptedSink::new(vec![None; 10])); // hangs: nothing leaves the queue
    let writer = SnapshotWriter::spawn(sink, 8, WRITE_TIMEOUT);
    let repeat = || Snapshot {
        is_repeat: true,
        ..snapshot("Quiet")
    };
    // No await here: the task has not run, so the 8 places are counted exactly.
    let queued = (0..8)
        .filter(|_| writer.try_queue(repeat()).is_ok())
        .count();
    assert_eq!(queued, 7, "refused once fewer than 2 places are free");
    writer.try_queue(snapshot("Moving")).unwrap();
    assert!(writer.try_queue(snapshot("Moving")).is_err());
}
