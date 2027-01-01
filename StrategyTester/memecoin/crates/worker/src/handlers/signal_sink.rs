//! Between the ingestion and the paper loop: every new token with a curve is a signal to buy.
//!
//! Buying everything is not a strategy: it is the baseline the filters will be compared with, and
//! it exercises the whole chain. The filtered strategy sends its own signals (`filtered_buys`).

use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use chrono::{DateTime, Utc};
use tokio::sync::mpsc;
use tracing::warn;

use crate::integrations::pumpportal::NewTokenEvent;
use crate::models::PaperStrategy;
use crate::repositories::{PaperSignal, RecordOutcome, SinkError, TokenSink};

/// Signals waiting for the paper loop. It empties the queue at every tick (a few seconds).
pub const SIGNAL_QUEUE: usize = 1_024;
/// Stored with the position (`decisionReasons`), so these are never mixed with a real strategy's.
pub const BASELINE_REASON: &str = "baseline: every new token is bought";

/// Hands signals to the paper loop without ever waiting for it.
#[derive(Debug, Clone)]
pub struct SignalSender {
    queue: mpsc::Sender<PaperSignal>,
    dropped: Arc<AtomicU64>,
}

pub fn signal_channel(capacity: usize) -> (SignalSender, mpsc::Receiver<PaperSignal>) {
    let (queue, signals) = mpsc::channel(capacity);
    let sender = SignalSender {
        queue,
        dropped: Arc::default(),
    };
    (sender, signals)
}

impl SignalSender {
    /// Never waits. `false`: the queue is full or closed, the signal is lost.
    pub(super) fn send(&self, signal: PaperSignal) -> bool {
        let Err(e) = self.queue.try_send(signal) else {
            return true;
        };
        let so_far: u64 = self.dropped.fetch_add(1, Ordering::Relaxed) + 1;
        warn!(error = %e, so_far, "paper signal lost");
        false
    }

    pub fn dropped(&self) -> u64 {
        self.dropped.load(Ordering::Relaxed)
    }
}

/// A [`TokenSink`] that stores through `inner`, then signals the new token. `None`: paper trading
/// is off, nothing is added.
#[derive(Debug)]
pub struct SignalSink<S> {
    inner: S,
    signals: Option<SignalSender>,
}

impl<S> SignalSink<S> {
    pub fn new(inner: S, signals: Option<SignalSender>) -> Self {
        Self { inner, signals }
    }
}

impl<S: TokenSink + Sync> TokenSink for SignalSink<S> {
    async fn record(
        &self,
        event: &NewTokenEvent,
        received_at: DateTime<Utc>,
    ) -> Result<RecordOutcome, SinkError> {
        let outcome: RecordOutcome = self.inner.record(event, received_at).await?;
        if let Some(signals) = &self.signals
            && outcome == RecordOutcome::Inserted
            && let Some(signal) = signal_for(event, received_at)
        {
            signals.send(signal);
        }
        Ok(outcome)
    }
}

/// `None` without a curve address: the curve is not followed, no price would ever come. The instant
/// is rounded up to the second, like the snapshots': never earlier than the event itself.
fn signal_for(event: &NewTokenEvent, received_at: DateTime<Utc>) -> Option<PaperSignal> {
    event.bonding_curve.as_ref()?;
    Some(PaperSignal {
        mint: event.mint.clone(),
        strategy: PaperStrategy::Baseline,
        at: u64::try_from(received_at.timestamp_millis())
            .ok()?
            .div_ceil(1_000),
        reasons: vec![BASELINE_REASON.to_owned()],
    })
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;

    use super::*;

    struct Answers(Result<RecordOutcome, SinkError>);

    impl TokenSink for Answers {
        async fn record(
            &self,
            _: &NewTokenEvent,
            _: DateTime<Utc>,
        ) -> Result<RecordOutcome, SinkError> {
            self.0.clone()
        }
    }

    fn event(bonding_curve: Option<&str>) -> NewTokenEvent {
        NewTokenEvent {
            mint: "M".into(),
            name: "N".into(),
            symbol: "S".into(),
            creator: "C".into(),
            bonding_curve: bonding_curve.map(str::to_owned),
            metadata_cid: None,
            is_mayhem: None,
        }
    }

    #[tokio::test]
    async fn a_new_token_with_a_curve_is_a_signal_at_the_next_whole_second() {
        let (sender, mut signals) = signal_channel(1);
        let sink = SignalSink::new(Answers(Ok(RecordOutcome::Inserted)), Some(sender));
        let at = Utc.timestamp_millis_opt(1_800_000_000_001).unwrap();
        let answer = sink.record(&event(Some("curve")), at).await;
        assert_eq!(answer, Ok(RecordOutcome::Inserted));
        let signal = signals.try_recv().unwrap();
        assert_eq!((signal.mint.as_str(), signal.at), ("M", 1_800_000_001));
        assert_eq!(signal.reasons, [BASELINE_REASON]);
    }

    #[tokio::test]
    async fn no_signal_for_a_known_a_refused_or_a_curveless_token() {
        for (answer, curve) in [
            (Ok(RecordOutcome::AlreadyKnown), Some("curve")),
            (Err(SinkError::transient("down")), Some("curve")),
            (Ok(RecordOutcome::Inserted), None),
        ] {
            let (sender, mut signals) = signal_channel(1);
            let sink = SignalSink::new(Answers(answer.clone()), Some(sender));
            assert_eq!(sink.record(&event(curve), Utc::now()).await, answer);
            assert!(signals.try_recv().is_err());
        }
    }

    #[tokio::test]
    async fn a_full_queue_is_counted_and_does_not_change_the_answer() {
        let (sender, _signals) = signal_channel(1);
        let sink = SignalSink::new(Answers(Ok(RecordOutcome::Inserted)), Some(sender.clone()));
        for _ in 0..3 {
            let answer = sink.record(&event(Some("curve")), Utc::now()).await;
            assert_eq!(answer, Ok(RecordOutcome::Inserted));
        }
        assert_eq!(sender.dropped(), 2);
    }
}
