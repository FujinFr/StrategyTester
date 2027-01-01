//! Reads the price of the judged tokens again, 1 min to 24 h after their final verdict, and keeps the report of what
//! each verdict was worth up to date.
//!
//! ```text
//!  final verdict ──► `tokenreturns` ──► due ──► 100 curves per call ──► outcome ──► `tokenreturns`
//!  (analysis.rs)                                                                         │ every 10 min
//!                                                                                        ▼
//!                                                                                 `returnreports`
//! ```

use std::num::NonZeroU64;
use std::time::Duration;

use chrono::{DateTime, Utc};
use memecoin_core::CurveState;
use mongodb::bson;
use tokio::time::{Interval, MissedTickBehavior};
use tokio_util::sync::CancellationToken;
use tracing::{debug, info, warn};

use crate::integrations::solana_rpc::{
    CURVES_CREDITS, CurveReader, MAX_CURVES, RpcFailure, is_billed,
};
use crate::models::{ReturnMeasureDoc, TokenReturnDoc, date_from_secs};
use crate::repositories::MongoReturnStore;
use crate::services::{BudgetMode, CreditMeter, Followed, Outcome, Step};

/// Time between two rounds: each one costs a call when a price is due, and new tokens never stop.
pub const RETURNS_TICK: Duration = Duration::from_secs(30);
const REPORT_EVERY: Duration = Duration::from_secs(10 * 60);
/// Tokens of one round. A minute brings far fewer; after a stop, rounds follow each other until none is left.
const ROUND_SIZE: i64 = 1_000;

/// What a round did.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Round {
    /// Tokens whose next outcome was stored.
    pub settled: usize,
    /// Tokens to read again at the next round: no credits, or no answer.
    pub left: usize,
    /// Others may be waiting.
    pub is_full: bool,
}

/// A token of the round, and its outcomes so far.
struct Turn {
    token: TokenReturnDoc,
    followed: Followed,
}

/// Runs until `cancel`. A failure is logged; what was not read is tried again until it is too late for it.
pub async fn run_returns(
    store: MongoReturnStore,
    chain: impl CurveReader,
    monthly_credits: NonZeroU64,
    cancel: &CancellationToken,
) {
    let mut meter: CreditMeter = CreditMeter::new(monthly_credits.get(), 100);
    let mut ticks: Interval = tokio::time::interval(RETURNS_TICK);
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut reports: Interval = tokio::time::interval(REPORT_EVERY);
    reports.set_missed_tick_behavior(MissedTickBehavior::Delay);
    loop {
        tokio::select! {
            () = cancel.cancelled() => return,
            _ = ticks.tick() => tokio::select! {
                () = cancel.cancelled() => return,
                () = catch_up(&store, &chain, &mut meter) => {}
            },
            _ = reports.tick() => tokio::select! {
                () = cancel.cancelled() => return,
                () = report(&store, &meter) => {}
            },
        }
    }
}

async fn catch_up(store: &MongoReturnStore, chain: &impl CurveReader, meter: &mut CreditMeter) {
    loop {
        match take_round(store, chain, meter, Utc::now()).await {
            Ok(round) => {
                debug!(
                    settled = round.settled,
                    left = round.left,
                    "prices after a verdict"
                );
                // those left, or refused by the database, would come first again, for nothing
                if !round.is_full || round.left > 0 || round.settled == 0 {
                    return;
                }
            }
            Err(e) => {
                warn!(error = %e, "prices after a verdict not stored");
                return;
            }
        }
    }
}

async fn report(store: &MongoReturnStore, meter: &CreditMeter) {
    match store.refresh(Utc::now()).await {
        Ok(report) => info!(
            rows = report.rows.len(),
            credits_this_month = meter.used_credits(),
            "returns per verdict updated"
        ),
        Err(e) => warn!(error = %e, "returns per verdict not updated"),
    }
}

/// Settles the tokens whose next horizon is reached at `now`.
pub async fn take_round(
    store: &MongoReturnStore,
    chain: &impl CurveReader,
    meter: &mut CreditMeter,
    now: DateTime<Utc>,
) -> Result<Round, mongodb::error::Error> {
    let due: Vec<TokenReturnDoc> = store.due(now, ROUND_SIZE).await?;
    let mut round = Round {
        is_full: i64::try_from(due.len()).is_ok_and(|len| len >= ROUND_SIZE),
        ..Round::default()
    };
    let now_secs: u64 = u64::try_from(now.timestamp()).unwrap_or(0);
    let (mut to_read, known): (Vec<Turn>, Vec<Turn>) = due
        .into_iter()
        .map(|token| settle_known(token, now_secs))
        .partition(|turn| turn.followed.step(now_secs) == Step::Read);
    for turn in &known {
        round.settled += save(store, turn, now).await;
    }
    for turns in to_read.chunks_mut(MAX_CURVES) {
        match read(chain, meter, turns, now).await {
            Some(curves) => {
                for (turn, curve) in turns.iter_mut().zip(curves) {
                    let outcome: Outcome = turn.followed.outcome(curve);
                    turn.followed.outcomes.push(outcome);
                }
            }
            None => round.left += turns.len(),
        }
        // even unread: an earlier horizon may have been settled on the way
        for turn in &*turns {
            round.settled += save(store, turn, now).await;
        }
    }
    Ok(round)
}

/// Goes through the horizons whose outcome needs no reading.
fn settle_known(token: TokenReturnDoc, now: u64) -> Turn {
    let mut followed: Followed = token.followed();
    while let Step::Known(outcome) = followed.step(now) {
        followed.outcomes.push(outcome);
    }
    Turn { token, followed }
}

/// The curves of `turns`, in the same order; `None` when they could not be read.
async fn read(
    chain: &impl CurveReader,
    meter: &mut CreditMeter,
    turns: &[Turn],
    now: DateTime<Utc>,
) -> Option<Vec<Option<CurveState>>> {
    log_budget(meter.evaluate(now));
    if meter.mode() == BudgetMode::Degraded {
        return None;
    }
    let addresses: Vec<&str> = turns.iter().map(|turn| turn.token.curve.as_str()).collect();
    let answer: Result<Vec<Option<CurveState>>, RpcFailure> = chain.curves(&addresses).await;
    if is_billed(&answer) {
        log_budget(meter.record_credits(CURVES_CREDITS, now));
    }
    answer
        .inspect_err(|e| warn!(error = %e, "curves not read"))
        .ok()
}

fn log_budget(change: Option<BudgetMode>) {
    match change {
        Some(BudgetMode::Degraded) => {
            warn!("credits of the returns spent too fast: the prices due now will be missing");
        }
        Some(BudgetMode::Normal) => info!("credits of the returns available again"),
        None => {}
    }
}

/// 1 when something new was stored, else 0. A write that fails does not stop the next ones, whose curves are paid for.
async fn save(store: &MongoReturnStore, turn: &Turn, now: DateTime<Utc>) -> usize {
    let known: usize = turn.token.measures.len();
    let measures: Vec<ReturnMeasureDoc> = ReturnMeasureDoc::new_ones(&turn.followed, known, now);
    if measures.is_empty() {
        return 0;
    }
    let next_due_at: Option<bson::DateTime> = turn.followed.next_due().map(date_from_secs);
    match store.add(&turn.token, &measures, next_due_at).await {
        Ok(is_stored) => usize::from(is_stored),
        Err(e) => {
            warn!(mint = %turn.token.mint, error = %e, "price after a verdict not stored");
            0
        }
    }
}
