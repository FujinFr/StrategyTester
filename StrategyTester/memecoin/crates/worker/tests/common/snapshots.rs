//! In-memory stand-ins for `curvesnapshots`, for the curve-feed tests.

use std::sync::{Arc, Mutex};

use chrono::{DateTime, Utc};
use memecoin_core::CurveState;
use memecoin_worker::repositories::{SnapshotSink, WriteError, WriteOutcome};
use tokio::sync::Semaphore;

/// What the fake stores per write: the mint, the instant the feed received the frame, the state, and
/// whether it is a repeat.
pub type Written = (String, DateTime<Utc>, CurveState, bool);

/// Fake storage, optionally GATED: a gated sink holds every write until [`open`](Self::open), like
/// a database that does not answer yet.
#[derive(Clone, Default)]
pub struct FakeSnapshotSink {
    pub writes: Arc<Mutex<Vec<Written>>>,
    gate: Option<Arc<Semaphore>>,
}

impl FakeSnapshotSink {
    pub fn gated() -> Self {
        Self {
            writes: Arc::default(),
            gate: Some(Arc::new(Semaphore::new(0))),
        }
    }

    /// Lets every held write, and every later one, through.
    pub fn open(&self) {
        if let Some(gate) = &self.gate {
            gate.add_permits(Semaphore::MAX_PERMITS / 2);
        }
    }

    pub fn count(&self) -> usize {
        self.writes.lock().unwrap().len()
    }

    pub fn states(&self) -> Vec<CurveState> {
        self.writes.lock().unwrap().iter().map(|w| w.2).collect()
    }
}

impl SnapshotSink for FakeSnapshotSink {
    async fn write(
        &self,
        mint: &str,
        captured_at: DateTime<Utc>,
        state: &CurveState,
        is_repeat: bool,
    ) -> Result<WriteOutcome, WriteError> {
        if let Some(gate) = &self.gate {
            gate.acquire().await.unwrap().forget();
        }
        self.writes
            .lock()
            .unwrap()
            .push((mint.to_owned(), captured_at, *state, is_repeat));
        Ok(WriteOutcome::Inserted)
    }
}
