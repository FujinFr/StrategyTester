//! Between the ingestion and the curve feed: every token stored for the first time is followed.
//!
//! ```text
//!  run_ingestion ──► TrackingSink::record ──► inner TokenSink (`tokens`)
//!                          │ Inserted, with a curve address
//!                          └──► TrackerHandle::start ──► curve feed (never waits)
//! ```

use std::sync::atomic::{AtomicU64, Ordering};

use chrono::{DateTime, Utc};
use tracing::warn;

use super::curve_feed::{StartRequest, TrackerHandle};
use crate::integrations::pumpportal::NewTokenEvent;
use crate::repositories::{RecordOutcome, SinkError, TokenSink};

/// One log line per this many tokens without a curve address: if the source stops sending the
/// field, every token is concerned.
const LOG_EVERY_MISSING: u64 = 100;

/// A [`TokenSink`] that stores through `inner`, then asks the feed to follow the new token.
///
/// The token is stored BEFORE the request: a snapshot is written with the token's `_id`. What the
/// feed does with the request (full queue, stopped feed) never changes the answer given to the
/// ingestion.
#[derive(Debug)]
pub(super) struct TrackingSink<S> {
    inner: S,
    tracker: TrackerHandle,
    without_curve: AtomicU64,
}

impl<S> TrackingSink<S> {
    pub(super) fn new(inner: S, tracker: TrackerHandle) -> Self {
        Self {
            inner,
            tracker,
            without_curve: AtomicU64::new(0),
        }
    }
}

impl<S: TokenSink + Sync> TokenSink for TrackingSink<S> {
    /// Only `Inserted` starts a follow-up: an `AlreadyKnown` token is a repeated event, whose first
    /// minutes may be long gone. Accepted loss: a write that succeeded but whose answer was lost
    /// is retried by the ingestion, comes back `AlreadyKnown`, and that token is not followed.
    async fn record(
        &self,
        event: &NewTokenEvent,
        received_at: DateTime<Utc>,
    ) -> Result<RecordOutcome, SinkError> {
        let outcome: RecordOutcome = self.inner.record(event, received_at).await?;
        if outcome == RecordOutcome::Inserted {
            self.follow(event);
        }
        Ok(outcome)
    }
}

impl<S> TrackingSink<S> {
    fn follow(&self, event: &NewTokenEvent) {
        let Some(address) = &event.bonding_curve else {
            self.count_without_curve(&event.mint);
            return;
        };
        self.tracker.start(StartRequest {
            mint: event.mint.clone(),
            address: address.clone(),
        });
    }

    fn count_without_curve(&self, mint: &str) {
        let so_far: u64 = self.without_curve.fetch_add(1, Ordering::Relaxed) + 1;
        if so_far % LOG_EVERY_MISSING == 1 {
            warn!(mint = %mint, so_far, "token without a Pump.fun curve address: not followed");
        }
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use tokio::sync::Notify;
    use tokio::sync::mpsc::error::TryRecvError;
    use tokio::time::timeout;

    use super::*;
    use crate::handlers::curve_feed::{FollowRequest, start_channel};

    /// Answers `answer` once released.
    struct GatedSink {
        released: Notify,
        answer: Result<RecordOutcome, SinkError>,
    }

    impl GatedSink {
        fn open(answer: Result<RecordOutcome, SinkError>) -> Self {
            let sink = Self::closed(answer);
            sink.released.notify_one();
            sink
        }

        fn closed(answer: Result<RecordOutcome, SinkError>) -> Self {
            Self {
                released: Notify::new(),
                answer,
            }
        }
    }

    impl TokenSink for GatedSink {
        async fn record(
            &self,
            _: &NewTokenEvent,
            _: DateTime<Utc>,
        ) -> Result<RecordOutcome, SinkError> {
            self.released.notified().await;
            self.released.notify_one(); // stays open for the next call
            self.answer.clone()
        }
    }

    fn event(mint: &str) -> NewTokenEvent {
        NewTokenEvent {
            mint: mint.into(),
            name: "N".into(),
            symbol: "S".into(),
            creator: "C".into(),
            bonding_curve: Some(format!("curve of {mint}")),
            metadata_cid: None,
            is_mayhem: None,
        }
    }

    #[tokio::test]
    async fn a_full_queue_neither_delays_nor_changes_the_answer() {
        let (tracker, mut requests) = start_channel(1);
        let inner = GatedSink::open(Ok(RecordOutcome::Inserted));
        let sink = TrackingSink::new(inner, tracker.clone());
        for mint in ["A", "B", "C"] {
            let (event, now) = (event(mint), Utc::now());
            let answer = timeout(Duration::from_secs(1), sink.record(&event, now)).await;
            assert_eq!(
                answer.expect("must not wait for the feed"),
                Ok(RecordOutcome::Inserted)
            );
        }
        assert_eq!(tracker.dropped(), 2);
        let expected = StartRequest {
            mint: "A".into(),
            address: "curve of A".into(),
        };
        assert!(
            matches!(requests.try_recv(), Ok(FollowRequest::Start(asked)) if asked == expected)
        );
    }

    #[tokio::test]
    async fn a_stopped_feed_does_not_change_the_answer() {
        let (tracker, requests) = start_channel(1);
        drop(requests);
        let inner = GatedSink::open(Ok(RecordOutcome::Inserted));
        let sink = TrackingSink::new(inner, tracker.clone());
        assert_eq!(
            sink.record(&event("A"), Utc::now()).await,
            Ok(RecordOutcome::Inserted)
        );
        assert_eq!(tracker.dropped(), 1);
    }

    #[tokio::test]
    async fn a_token_not_stored_is_not_followed() {
        for answer in [
            Err(SinkError::transient("down")),
            Ok(RecordOutcome::AlreadyKnown),
        ] {
            let (tracker, mut requests) = start_channel(1);
            let sink = TrackingSink::new(GatedSink::open(answer.clone()), tracker);
            assert_eq!(sink.record(&event("A"), Utc::now()).await, answer);
            assert!(matches!(requests.try_recv(), Err(TryRecvError::Empty)));
        }
    }

    #[tokio::test]
    async fn the_request_leaves_only_once_the_token_is_stored() {
        let (tracker, mut requests) = start_channel(1);
        let inner = GatedSink::closed(Ok(RecordOutcome::Inserted));
        let sink = TrackingSink::new(inner, tracker);
        let event = event("A");
        let mut pending = std::pin::pin!(sink.record(&event, Utc::now()));

        let early = timeout(Duration::from_millis(20), pending.as_mut()).await;
        assert!(early.is_err(), "the database has not answered yet");
        assert!(matches!(requests.try_recv(), Err(TryRecvError::Empty)));

        sink.inner.released.notify_one();
        assert_eq!(pending.await, Ok(RecordOutcome::Inserted));
        assert!(requests.try_recv().is_ok());
    }
}
