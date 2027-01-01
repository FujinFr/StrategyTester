//! Between the storage and the analysis: every new token and every curve stored is copied to it.
//!
//! ```text
//!  ingestion  ──► AnalysedTokens ──► TokenSink (`tokens`)
//!                       └──────────┐
//!                                  ▼ never waits
//!                             AnalysisSender ──► analysis loop
//!                                  ▲
//!                       ┌──────────┘
//!  curve feed ──► AnalysedCurves ──► SnapshotSink (`curvesnapshots`)
//! ```

use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use chrono::{DateTime, Utc};
use memecoin_core::{CurveState, Measured};
use solana_address::Address;
use tokio::sync::mpsc;
use tracing::warn;

use crate::integrations::pumpportal::NewTokenEvent;
use crate::repositories::{
    RecordOutcome, SinkError, SnapshotSink, TokenSink, WriteError, WriteOutcome,
};
use crate::services::NewToken;

/// Events waiting for the analysis loop, which only sorts them: it empties the queue at once.
pub const ANALYSIS_QUEUE: usize = 4_096;
/// One log line per this many lost events.
const LOG_EVERY_LOST: u64 = 100;

/// What the analysis needs to know.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum AnalysisEvent {
    Launched(NewToken),
    Curve {
        mint: String,
        state: Measured<CurveState>,
    },
}

#[derive(Debug, Clone)]
pub struct AnalysisSender {
    queue: mpsc::Sender<AnalysisEvent>,
    lost: Arc<AtomicU64>,
}

pub fn analysis_channel(capacity: usize) -> (AnalysisSender, mpsc::Receiver<AnalysisEvent>) {
    let (queue, events) = mpsc::channel(capacity);
    let sender = AnalysisSender {
        queue,
        lost: Arc::default(),
    };
    (sender, events)
}

impl AnalysisSender {
    pub(super) fn send(&self, event: AnalysisEvent) {
        if let Err(e) = self.queue.try_send(event) {
            let so_far: u64 = self.lost.fetch_add(1, Ordering::Relaxed) + 1;
            if so_far % LOG_EVERY_LOST == 1 {
                warn!(error = %e, so_far, "event lost for the analysis");
            }
        }
    }
}

/// A [`TokenSink`] that stores through `inner`, then announces the new token. `None`: no analysis.
#[derive(Debug)]
pub struct AnalysedTokens<S> {
    inner: S,
    analysis: Option<AnalysisSender>,
}

impl<S> AnalysedTokens<S> {
    pub fn new(inner: S, analysis: Option<AnalysisSender>) -> Self {
        Self { inner, analysis }
    }
}

impl<S: TokenSink + Sync> TokenSink for AnalysedTokens<S> {
    async fn record(
        &self,
        event: &NewTokenEvent,
        received_at: DateTime<Utc>,
    ) -> Result<RecordOutcome, SinkError> {
        let outcome: RecordOutcome = self.inner.record(event, received_at).await?;
        if let Some(analysis) = &self.analysis
            && outcome == RecordOutcome::Inserted
            && let Some(token) = new_token(event, received_at)
        {
            analysis.send(AnalysisEvent::Launched(token));
        }
        Ok(outcome)
    }
}

/// `None` for a token of another launchpad: nothing here can read its curve.
fn new_token(event: &NewTokenEvent, received_at: DateTime<Utc>) -> Option<NewToken> {
    Some(NewToken {
        mint: event.mint.clone(),
        curve: event.bonding_curve.clone()?,
        creator: event.creator.parse::<Address>().ok()?.to_bytes(),
        created_at: received_at.timestamp().try_into().ok()?,
        is_mayhem: event.is_mayhem,
    })
}

/// A [`SnapshotSink`] that hands over a copy, then stores through `inner`.
#[derive(Debug)]
pub struct AnalysedCurves<S> {
    inner: S,
    analysis: Option<AnalysisSender>,
}

impl<S> AnalysedCurves<S> {
    pub fn new(inner: S, analysis: Option<AnalysisSender>) -> Self {
        Self { inner, analysis }
    }
}

impl<S: SnapshotSink + Sync> SnapshotSink for AnalysedCurves<S> {
    async fn write(
        &self,
        mint: &str,
        captured_at: DateTime<Utc>,
        state: &CurveState,
        is_repeat: bool,
    ) -> Result<WriteOutcome, WriteError> {
        // Handed over first: a verdict needs a fresh curve, not a stored one. Sent again, it only says that the state is still true.
        if let Some(analysis) = &self.analysis
            && let Ok(observed_at) = captured_at.timestamp().try_into()
        {
            analysis.send(AnalysisEvent::Curve {
                mint: mint.to_owned(),
                state: Measured {
                    value: *state,
                    observed_at,
                },
            });
        }
        self.inner.write(mint, captured_at, state, is_repeat).await
    }
}

#[cfg(test)]
mod tests {
    use chrono::TimeZone;

    use super::*;

    const CREATOR: &str = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

    struct Stored(RecordOutcome);

    impl TokenSink for Stored {
        async fn record(
            &self,
            _: &NewTokenEvent,
            _: DateTime<Utc>,
        ) -> Result<RecordOutcome, SinkError> {
            Ok(self.0)
        }
    }

    impl SnapshotSink for Stored {
        async fn write(
            &self,
            _: &str,
            _: DateTime<Utc>,
            _: &CurveState,
            _: bool,
        ) -> Result<WriteOutcome, WriteError> {
            Ok(WriteOutcome::Inserted)
        }
    }

    fn event(curve: Option<&str>) -> NewTokenEvent {
        NewTokenEvent {
            mint: "M".into(),
            name: "N".into(),
            symbol: "S".into(),
            creator: CREATOR.into(),
            bonding_curve: curve.map(str::to_owned),
            metadata_cid: None,
            is_mayhem: None,
        }
    }

    fn at() -> DateTime<Utc> {
        Utc.timestamp_millis_opt(1_800_000_000_900).unwrap()
    }

    #[tokio::test]
    async fn only_a_new_pump_fun_token_is_announced() {
        let (sender, mut events) = analysis_channel(4);
        let new = AnalysedTokens::new(Stored(RecordOutcome::Inserted), Some(sender.clone()));
        let known = AnalysedTokens::new(Stored(RecordOutcome::AlreadyKnown), Some(sender));
        known.record(&event(Some("C")), at()).await.unwrap();
        new.record(&event(None), at()).await.unwrap();
        new.record(&event(Some("C")), at()).await.unwrap();
        let Some(AnalysisEvent::Launched(token)) = events.recv().await else {
            panic!("a launch")
        };
        assert_eq!(
            (token.curve.as_str(), token.created_at),
            ("C", 1_800_000_000)
        );
        assert_eq!(
            token.creator,
            CREATOR.parse::<Address>().unwrap().to_bytes()
        );
        assert!(events.try_recv().is_err());
    }

    #[tokio::test]
    async fn a_full_queue_never_stops_the_storage() {
        let (sender, mut events) = analysis_channel(1);
        let curves = AnalysedCurves::new(Stored(RecordOutcome::Inserted), Some(sender));
        let state = CurveState {
            virtual_sol_reserves: 1,
            virtual_token_reserves: 2,
            real_sol_reserves: 0,
            real_token_reserves: 0,
            complete: false,
        };
        for _ in 0..3 {
            curves.write("M", at(), &state, false).await.unwrap();
        }
        assert!(matches!(
            events.recv().await,
            Some(AnalysisEvent::Curve { state, .. }) if state.observed_at == 1_800_000_000
        ));
        assert!(events.try_recv().is_err());
    }
}
