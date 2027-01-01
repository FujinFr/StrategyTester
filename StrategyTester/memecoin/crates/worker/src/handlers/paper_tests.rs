use std::sync::{Arc, Mutex};

use memecoin_core::{CurveState, ExitReason};

use super::*;
use crate::models::PaperStrategy;

const SIGNAL_AT: u64 = 1_800_000_000;

/// Stands for the database: every snapshot is visible from its own instant on.
#[derive(Clone, Default)]
struct FakeStorage(Arc<Mutex<Inner>>);

#[derive(Default)]
struct Inner {
    points: Vec<CurvePoint>,
    open: Vec<PaperSignal>,
    saved: Vec<(PaperSignal, PaperOutcome)>,
    asked: Vec<(String, u64, u64)>,
    error: Option<PaperStoreError>,
    /// The reads of this mint always fail, whatever `error` says.
    broken_mint: Option<String>,
}

impl FakeStorage {
    fn with(points: Vec<CurvePoint>) -> Self {
        let storage = Self::default();
        storage.0.lock().unwrap().points = points;
        storage
    }

    fn fail(&self, error: Option<PaperStoreError>) {
        self.0.lock().unwrap().error = error;
    }

    fn outcomes(&self) -> Vec<PaperOutcome> {
        let inner = self.0.lock().unwrap();
        inner.saved.iter().map(|(_, outcome)| *outcome).collect()
    }

    fn reads(&self) -> usize {
        self.0.lock().unwrap().asked.len()
    }
}

impl PaperStorage for FakeStorage {
    async fn open_signals(&self) -> Result<Vec<PaperSignal>, PaperStoreError> {
        let inner = self.0.lock().unwrap();
        inner.error.clone().map_or(Ok(inner.open.clone()), Err)
    }

    async fn points(
        &self,
        mint: &str,
        from: u64,
        to: u64,
    ) -> Result<Vec<CurvePoint>, PaperStoreError> {
        let mut inner = self.0.lock().unwrap();
        inner.asked.push((mint.to_owned(), from, to));
        if inner.broken_mint.as_deref() == Some(mint) {
            return Err(PaperStoreError::Unavailable("broken".into()));
        }
        if let Some(error) = &inner.error {
            return Err(error.clone());
        }
        let in_window = |point: &&CurvePoint| (from..=to).contains(&point.at);
        Ok(inner.points.iter().filter(in_window).copied().collect())
    }

    async fn save(
        &self,
        signal: &PaperSignal,
        outcome: &PaperOutcome,
    ) -> Result<SaveOutcome, PaperStoreError> {
        let mut inner = self.0.lock().unwrap();
        inner.saved.push((signal.clone(), *outcome));
        Ok(match outcome {
            PaperOutcome::Pending => SaveOutcome::NotYet,
            PaperOutcome::Unevaluable { entry: None, .. } => SaveOutcome::NeverBought,
            PaperOutcome::Open { .. } => SaveOutcome::Open,
            _ => SaveOutcome::Final,
        })
    }
}

/// The curve once `sol` SOL have been bought on it.
fn point(after: u64, sol: u64) -> CurvePoint {
    let virtual_sol_reserves: u64 = (30 + sol) * 1_000_000_000;
    let virtual_token_reserves: u64 = 1_073_000_000_000_000 / (30 + sol) * 30;
    CurvePoint {
        at: SIGNAL_AT + after,
        state: CurveState {
            virtual_sol_reserves,
            virtual_token_reserves,
            real_sol_reserves: sol * 1_000_000_000,
            real_token_reserves: virtual_token_reserves - 279_900_000_000_000,
            complete: false,
        },
    }
}

fn signal(mint: &str) -> PaperSignal {
    PaperSignal {
        mint: mint.into(),
        strategy: PaperStrategy::Baseline,
        at: SIGNAL_AT,
        reasons: vec!["test".into()],
    }
}

fn desk(storage: &FakeStorage) -> PaperDesk<FakeStorage> {
    PaperDesk::new(storage.clone(), ValidPaperConfig::default())
}

#[tokio::test]
async fn a_position_opens_is_written_once_then_closes_and_is_dropped() {
    let storage = FakeStorage::with(vec![point(1, 0), point(30, 15)]);
    let mut desk = desk(&storage);
    desk.add(signal("A"));
    // Entry at +5, sure at +15; take profit seen at +30, sold at +35, sure at +45.
    for after in [0, 14, 15, 20, 25, 44] {
        desk.tick(SIGNAL_AT + after).await;
    }
    let outcomes = storage.outcomes();
    assert_eq!(outcomes.len(), 1, "{outcomes:?}");
    assert!(matches!(outcomes[0], PaperOutcome::Open { .. }));

    desk.tick(SIGNAL_AT + 45).await;
    let outcomes = storage.outcomes();
    let PaperOutcome::Closed { reason, .. } = outcomes[1] else {
        panic!("{:?}", outcomes[1]);
    };
    assert_eq!(reason, ExitReason::TakeProfit);
    assert_eq!((desk.active(), desk.stats().closed), (0, 1));
}

#[tokio::test]
async fn the_database_is_not_read_before_the_entry_is_sure() {
    let storage = FakeStorage::with(vec![point(1, 0)]);
    let mut desk = desk(&storage);
    desk.add(signal("A"));
    desk.tick(SIGNAL_AT + 14).await;
    assert_eq!(storage.reads(), 0);
    desk.tick(SIGNAL_AT + 15).await;
    // From the oldest snapshot that may price the entry, up to now.
    let asked = storage.0.lock().unwrap().asked.clone();
    assert_eq!(asked, [("A".into(), SIGNAL_AT - 55, SIGNAL_AT + 15)]);
}

#[tokio::test]
async fn a_token_without_any_snapshot_is_counted_and_dropped() {
    let storage = FakeStorage::default();
    let mut desk = desk(&storage);
    desk.add(signal("A"));
    desk.tick(SIGNAL_AT + 20).await;
    assert_eq!(desk.active(), 1, "a late snapshot may still arrive");
    desk.tick(SIGNAL_AT + 200).await;
    assert_eq!((desk.active(), desk.stats().never_bought), (0, 1));
}

#[tokio::test]
async fn a_position_whose_curve_goes_silent_ends_unevaluable() {
    let storage = FakeStorage::with(vec![point(1, 0)]);
    let mut desk = desk(&storage);
    desk.add(signal("A"));
    desk.tick(SIGNAL_AT + 20).await;
    desk.tick(SIGNAL_AT + 4_000).await;
    assert_eq!((desk.active(), desk.stats().unevaluable), (0, 1));
}

#[tokio::test]
async fn open_positions_of_the_previous_run_are_resumed_once() {
    let storage = FakeStorage::with(vec![point(1, 0)]);
    storage.0.lock().unwrap().open = vec![signal("A"), signal("B")];
    let mut desk = desk(&storage);
    desk.add(signal("A")); // already known: not simulated twice
    desk.tick(SIGNAL_AT + 20).await;
    desk.tick(SIGNAL_AT + 25).await;
    assert_eq!((desk.active(), desk.stats().resumed), (2, 1));
}

#[tokio::test]
async fn a_database_down_keeps_every_signal_and_ends_the_pass() {
    let storage = FakeStorage::with(vec![point(1, 0)]);
    let mut desk = desk(&storage);
    desk.add(signal("A"));
    desk.add(signal("B"));
    let down = PaperStoreError::Unavailable("down".into());
    storage.fail(Some(down.clone()));
    desk.tick(SIGNAL_AT + 20).await;
    assert_eq!(storage.reads(), 0, "the open positions come first");

    storage.fail(None);
    desk.tick(SIGNAL_AT).await; // resumed, nothing to read yet
    storage.fail(Some(down));
    desk.tick(SIGNAL_AT + 20).await;
    assert_eq!((storage.reads(), desk.active()), (1, 2));

    storage.fail(None);
    desk.tick(SIGNAL_AT + 25).await;
    assert_eq!(storage.outcomes().len(), 2);
}

#[tokio::test]
async fn a_signal_that_always_fails_does_not_starve_the_others() {
    let storage = FakeStorage::with(vec![point(1, 0)]);
    storage.0.lock().unwrap().broken_mint = Some("A".into());
    let mut desk = desk(&storage);
    for mint in ["A", "B", "C"] {
        desk.add(signal(mint));
    }
    desk.tick(SIGNAL_AT + 20).await;
    assert!(storage.outcomes().is_empty());
    desk.tick(SIGNAL_AT + 25).await;
    assert_eq!(storage.outcomes().len(), 2);
    assert_eq!(desk.active(), 3);
}

#[tokio::test]
async fn a_refused_signal_is_dropped() {
    let storage = FakeStorage::with(vec![point(1, 0)]);
    let mut desk = desk(&storage);
    desk.tick(SIGNAL_AT).await;
    desk.add(signal("A"));
    storage.fail(Some(PaperStoreError::Rejected("bad".into())));
    desk.tick(SIGNAL_AT + 20).await;
    assert_eq!((desk.active(), desk.stats().failed), (0, 1));
}

#[tokio::test]
async fn the_loop_takes_the_signals_and_stops_on_cancel() {
    let storage = FakeStorage::default();
    let (sender, signals) = mpsc::channel(4);
    sender.send(signal("A")).await.unwrap();
    let cancel = CancellationToken::new();
    let task = {
        let (storage, cancel) = (storage.clone(), cancel.clone());
        let config = ValidPaperConfig::default();
        tokio::spawn(async move { run_paper(storage, config, signals, &cancel).await })
    };
    // The first pass starts at once.
    tokio::time::sleep(Duration::from_millis(100)).await;
    cancel.cancel();
    assert_eq!(task.await.unwrap().signals, 1);
}
