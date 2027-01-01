//! The snapshot writer: the task between the curve feed and `curvesnapshots`. Separate from the
//! socket, so that a slow database never stalls the reading.
//!
//! ```text
//!  curve_feed ──try_send──► queue (mpsc 1024) ──► run_writer ──► write_with_retry ──► SnapshotSink
//!                                                    │              failing: 3 tries, 5 s each
//!                                                    ▼              refused: 1 try
//!                                             WriterStats (watch) ──► summary line, final report
//! ```
//!
//! No circuit breaker here, unlike the ingestion: nothing waits on this task, and a breaker would
//! throw away what the queue can keep. An outage is absorbed for a few minutes: the snapshot being
//! written gets about 15 s of tries before it is counted `failed`, the others wait in the queue and
//! are stored when the database is back; once the queue is full, the newest ones are lost.

use std::sync::Arc;
use std::time::Duration;

use backon::ExponentialBackoff;
use chrono::Utc;
use memecoin_core::PaperConfig;
use tokio::sync::mpsc::error::TrySendError;
use tokio::sync::{mpsc, watch};
use tokio::task::JoinHandle;
use tokio::time::{sleep, timeout};
use tokio_util::sync::CancellationToken;
use tracing::{debug, error, warn};

use crate::repositories::{SnapshotSink, WriteError, WriteOutcome};
use crate::services::Snapshot;
use crate::utils::retry::write_retry_waits;

/// How many times a snapshot write is tried in all, and how long one try may last.
pub const WRITE_ATTEMPTS: usize = 3;
pub const WRITE_TIMEOUT: Duration = Duration::from_secs(5);
/// How long the writer may take, after the stop, to empty its queue.
pub const DRAIN_TIMEOUT: Duration = Duration::from_secs(5);

/// What the writer task did with the snapshots it received.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct WriterStats {
    pub inserted: u64,
    /// Inserted more than [`PaperConfig::max_ingest_lag_secs`] after the capture: a paper outcome may
    /// have been given without this snapshot. A lower bound: when a `duplicate` was stored is unknown.
    pub late: u64,
    pub duplicate: u64,
    pub unknown_token: u64,
    /// Refused by the database (bad document): not retried.
    pub refused: u64,
    /// Still failing after every try.
    pub failed: u64,
    /// Not written because the drain ran out of time at the stop.
    pub lost_at_stop: u64,
}

/// The feed's side of the writer: the queue, the running counters, and the way to stop it.
pub(super) struct SnapshotWriter {
    queue: mpsc::Sender<Snapshot>,
    stats: watch::Receiver<WriterStats>,
    stop: CancellationToken,
    task: JoinHandle<()>,
}

impl SnapshotWriter {
    /// Starts the writer task. `sink` is shared (`Arc`): the task must own its handle on it.
    pub(super) fn spawn<S>(sink: Arc<S>, capacity: usize, write_timeout: Duration) -> Self
    where
        S: SnapshotSink + Send + Sync + 'static,
    {
        let (queue, snapshots) = mpsc::channel(capacity.max(1));
        let (progress, stats) = watch::channel(WriterStats::default());
        let stop = CancellationToken::new();
        let task = tokio::spawn(run_writer(
            sink,
            snapshots,
            write_timeout,
            progress,
            stop.clone(),
        ));
        Self {
            queue,
            stats,
            stop,
            task,
        }
    }

    /// Queues a snapshot without waiting. `Err` = lost: the queue is full, or the task is gone.
    /// The last quarter of the queue is kept for real changes: a repeat must never cost one.
    pub(super) fn try_queue(&self, snapshot: Snapshot) -> Result<(), TrySendError<Snapshot>> {
        if snapshot.is_repeat && self.queue.capacity() < self.queue.max_capacity() / 4 {
            return Err(TrySendError::Full(snapshot));
        }
        self.queue.try_send(snapshot)
    }

    /// What was counted so far.
    pub(super) fn stats(&self) -> WriterStats {
        *self.stats.borrow()
    }

    /// Lets the writer empty its queue, but not for ever: a database that hangs must not hold the
    /// process once it was asked to stop. When the time is up the task is told to stop, and the
    /// snapshots left in its queue are lost. Returns the final count in every case.
    pub(super) async fn finish(self, drain_timeout: Duration) -> WriterStats {
        let Self {
            queue,
            stats,
            stop,
            mut task,
        } = self;
        // The queue closes when its last sender is gone: the task then finishes what is left.
        drop(queue);
        let joined = match timeout(drain_timeout, &mut task).await {
            Ok(joined) => joined,
            Err(_) => {
                stop.cancel();
                let joined = task.await;
                warn!(
                    lost = stats.borrow().lost_at_stop,
                    "the snapshot writer did not finish in time: the snapshots left are lost"
                );
                joined
            }
        };
        if let Err(e) = joined {
            error!(error = %e, "the snapshot writer task failed");
        }
        let last: WriterStats = *stats.borrow();
        last
    }
}

/// The writer task: stores each snapshot, one at a time, until every sender is gone or `stop` is
/// triggered (the drain ran out of time). `progress` always holds the latest count.
async fn run_writer<S: SnapshotSink>(
    sink: Arc<S>,
    mut queue: mpsc::Receiver<Snapshot>,
    write_timeout: Duration,
    progress: watch::Sender<WriterStats>,
    stop: CancellationToken,
) {
    loop {
        let snapshot: Snapshot = tokio::select! {
            biased;
            () = stop.cancelled() => {
                progress.send_modify(|stats| stats.lost_at_stop += queue.len() as u64);
                return;
            }
            next = queue.recv() => match next {
                Some(snapshot) => snapshot,
                None => return,
            },
        };
        // A write that hangs is cut at once by the stop: its snapshot is lost with the queued ones.
        let written = tokio::select! {
            biased;
            () = stop.cancelled() => {
                progress.send_modify(|stats| stats.lost_at_stop += 1 + queue.len() as u64);
                return;
            }
            written = write_with_retry(sink.as_ref(), &snapshot, write_timeout) => written,
        };
        progress.send_modify(|stats| count(stats, &snapshot, written));
    }
}

/// Counts and logs what became of one snapshot.
fn count(stats: &mut WriterStats, snapshot: &Snapshot, written: Result<WriteOutcome, WriteError>) {
    match written {
        Ok(WriteOutcome::Inserted) => {
            stats.inserted += 1;
            count_if_late(stats, snapshot);
            debug!(mint = %snapshot.mint, slot = snapshot.slot, "curve snapshot stored");
        }
        Ok(WriteOutcome::Duplicate) => {
            stats.duplicate += 1;
            debug!(mint = %snapshot.mint, "curve snapshot already stored");
        }
        Ok(WriteOutcome::UnknownToken) => {
            stats.unknown_token += 1;
            warn!(mint = %snapshot.mint, "no token document for this mint: snapshot dropped");
        }
        Err(e) => {
            if e.transient {
                stats.failed += 1;
            } else {
                stats.refused += 1;
            }
            error!(mint = %snapshot.mint, error = %e, transient = e.transient, "curve snapshot not stored");
        }
    }
}

/// The paper simulation takes for granted that every snapshot is stored within a fixed time; nothing
/// else says when a slow database breaks that. One line at the first, a backlog has hundreds of them.
/// The default lag is the one in use: `settings.rs` never overrides it. Pass it here the day it does.
fn count_if_late(stats: &mut WriterStats, snapshot: &Snapshot) {
    let delay_secs: i64 = (Utc::now() - snapshot.captured_at).num_seconds();
    if delay_secs <= PaperConfig::default().max_ingest_lag_secs.cast_signed() {
        return;
    }
    stats.late += 1;
    if stats.late == 1 {
        warn!(mint = %snapshot.mint, delay_secs, "curve snapshots stored too late for the paper simulation: the summary counts them");
    }
}

/// One snapshot, tried [`WRITE_ATTEMPTS`] times (each at most `write_timeout`, short waits between
/// two). Safe to repeat: the sink is idempotent per `{ mint, captured_at }`, so a write that went
/// through but whose answer was lost comes back as `Duplicate`. An unknown token is an answer and a
/// refused document would be refused again: neither is retried. After the last failure the
/// snapshot is dropped, by decision.
async fn write_with_retry<S: SnapshotSink>(
    sink: &S,
    snapshot: &Snapshot,
    write_timeout: Duration,
) -> Result<WriteOutcome, WriteError> {
    let mut waits: ExponentialBackoff = write_retry_waits(WRITE_ATTEMPTS);
    loop {
        let attempt: Result<WriteOutcome, WriteError> = timeout(
            write_timeout,
            sink.write(
                &snapshot.mint,
                snapshot.captured_at,
                &snapshot.state,
                snapshot.is_repeat,
            ),
        )
        .await
        .unwrap_or_else(|_| Err(WriteError::transient("timeout")));
        match attempt {
            Err(e) if e.transient => match waits.next() {
                Some(wait) => {
                    warn!(mint = %snapshot.mint, error = %e, "snapshot write failed, retrying");
                    sleep(wait).await;
                }
                None => return Err(e),
            },
            done => return done,
        }
    }
}

#[cfg(test)]
#[path = "snapshot_writer_tests.rs"]
mod tests;
