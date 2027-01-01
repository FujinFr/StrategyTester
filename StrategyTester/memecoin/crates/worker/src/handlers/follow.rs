//! The ingestion and the curve feed running side by side (when `HELIUS_WS_URL` is set).
//!
//! ```text
//!  cancel ─┬─► run_ingestion ──TrackingSink──► requests ──► run_curve_feed (own task) ◄─┬─ cancel
//!          └─────────────────────────────────────────────────────────────────────────────┘
//!  both stop at once; the end waits for the feed (last unsubscriptions, writer's queue emptied)
//! ```

use std::sync::Arc;

use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;
use tracing::error;

use super::curve_feed::{FeedConfig, FeedReport, FollowRequest, TrackerHandle, run_curve_feed};
use super::ingest::{IngestConfig, run_ingestion};
use super::tracking_sink::TrackingSink;
use crate::repositories::{SnapshotSink, TokenSink};

/// Stores the new tokens and follows their curves until `cancel`. The feed is an extra: if its
/// task dies, the tokens are still stored. `requests`: the two ends of [`super::start_channel`], made by the
/// caller because others may ask the feed too. `None` in that case, the feed's report otherwise.
pub async fn ingest_and_follow<T, S>(
    ingest: &IngestConfig,
    tokens: T,
    feed: FeedConfig,
    snapshots: Arc<S>,
    (tracker, requests): (TrackerHandle, mpsc::Receiver<FollowRequest>),
    cancel: &CancellationToken,
) -> Option<FeedReport>
where
    T: TokenSink + Sync,
    S: SnapshotSink + Send + Sync + 'static,
{
    let feed_task: JoinHandle<FeedReport> = {
        let cancel: CancellationToken = cancel.clone();
        tokio::spawn(async move { run_curve_feed(&feed, snapshots, requests, &cancel).await })
    };
    // Awaited together, so that a dead feed is logged when it dies and not at the stop.
    let sink: TrackingSink<T> = TrackingSink::new(tokens, tracker);
    let ((), report) = tokio::join!(run_ingestion(ingest, &sink, cancel), async {
        feed_task
            .await
            .inspect_err(|e| error!(error = %e, "the curve feed died: tokens are only stored"))
            .ok()
    });
    report
}
