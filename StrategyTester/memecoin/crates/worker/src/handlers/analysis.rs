//! Judges every new token during its first minutes (spec § 5 to § 8).
//!
//! ```text
//!  new tokens, curves ──► Watchlist ──► due, each in its own task:
//!                              ▲          curve rejected already? ── yes ──┐
//!                              │          no: mint + trades (paid calls)   │
//!                              │                      ▼                    ▼
//!                              └── History ◄── measures ──► filters ──► score ──► `tokenassessments`
//! ```
//!
//! An approved token is also bought by the simulator, before the write: a slow database must not date the buy
//! from a price already gone. The operator is told once (`alerts`).
//!
//! The paid calls have their own share of the monthly credits. Past it, the verdicts go on with the
//! curve alone: the measures are missing, so the token is quarantined, never approved.

use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use backon::Retryable;
use chrono::Utc;
use memecoin_core::{CurveState, Measured, TokenObservation};
use tokio::sync::{Semaphore, mpsc};
use tokio::task::{JoinError, JoinSet};
use tokio::time::{Interval, MissedTickBehavior, timeout};
use tokio_util::sync::CancellationToken;
use tracing::{debug, error, info, warn};

use super::alerts::AlertSender;
use super::analysis_sink::AnalysisEvent;
use super::filtered_buys::FilteredBuys;
use crate::integrations::solana_rpc::{
    ChainReader, MINT_CREDITS, PAGE_CREDITS, Page, RpcFailure, is_billed,
};
use crate::repositories::AssessmentStorage;
use crate::services::{
    Alert, Assessment, BudgetMode, CreditMeter, Due, History, NewToken, PriceStart, Rules,
    Schedule, Watchlist,
};
use crate::utils::retry::write_retry_waits;
use crate::utils::time::unix_now;

const TICK: Duration = Duration::from_secs(1);
const SUMMARY_EVERY: Duration = Duration::from_secs(300);
/// Tokens read at the same time. Helius' free plan allows 10 requests per second.
const READERS: usize = 4;
/// Pages read for one verdict (100 transactions each). A token that trades faster is judged on its
/// first trades, dated as such, and read further at the next verdict.
const MAX_PAGES: usize = 10;
/// Time given to the reading of one token, so that a slow node does not hold every reader. What was read
/// by then is kept.
const READING_TIMEOUT: Duration = Duration::from_secs(20);
const SAVE_ATTEMPTS: usize = 3;

#[derive(Debug, Clone)]
pub struct AnalysisConfig {
    pub schedule: Schedule,
    /// Tokens watched at once.
    pub max_tokens: usize,
    pub rules: Rules,
    /// Credits of the paid calls per month.
    pub monthly_credits: u64,
    /// Have the price read again after the final verdict (`returns.rs`).
    pub follows_prices: bool,
}

/// Runs until `cancel`; the verdicts being given are then dropped.
pub async fn run_analysis<C, S>(
    config: AnalysisConfig,
    chain: C,
    store: S,
    buys: Option<FilteredBuys>,
    alerts: Option<AlertSender>,
    mut events: mpsc::Receiver<AnalysisEvent>,
    cancel: &CancellationToken,
) where
    C: ChainReader + Send + Sync + 'static,
    S: AssessmentStorage + Send + Sync + 'static,
{
    let mut watchlist: Watchlist = Watchlist::new(config.schedule, config.max_tokens);
    let analyst = Arc::new(Analyst {
        chain,
        store,
        buys,
        alerts,
        rules: config.rules,
        follows_prices: config.follows_prices,
        meter: Mutex::new(CreditMeter::new(config.monthly_credits, 100)),
        readers: Semaphore::new(READERS),
    });
    let mut verdicts: JoinSet<(String, History)> = JoinSet::new();
    let mut ticks: Interval = tokio::time::interval(TICK);
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    let mut summary: Interval = tokio::time::interval(SUMMARY_EVERY);
    loop {
        tokio::select! {
            () = cancel.cancelled() => return,
            Some(event) = events.recv() => receive(&mut watchlist, event),
            Some(verdict) = verdicts.join_next() => take_back(&mut watchlist, verdict),
            _ = ticks.tick() => {
                // What is already known counts before a verdict; what comes meanwhile waits its turn.
                for _ in 0..events.len() {
                    if let Ok(event) = events.try_recv() {
                        receive(&mut watchlist, event);
                    }
                }
                for due in watchlist.take_due(unix_now()) {
                    let analyst = Arc::clone(&analyst);
                    verdicts.spawn(async move { analyst.assess(due).await });
                }
            }
            _ = summary.tick() => info!(
                watched = watchlist.len(),
                credits_this_month = analyst.used_credits(),
                "analysis"
            ),
        }
    }
}

fn receive(watchlist: &mut Watchlist, event: AnalysisEvent) {
    match event {
        AnalysisEvent::Launched(token) => {
            let mint = token.mint.clone();
            if !watchlist.add(token) {
                warn!(%mint, "too many tokens watched: this one gets no verdict");
            }
        }
        AnalysisEvent::Curve { mint, state } => watchlist.update_curve(&mint, state),
    }
}

/// A verdict that crashed never gives its history back: that token gets no other one.
fn take_back(watchlist: &mut Watchlist, verdict: Result<(String, History), JoinError>) {
    match verdict {
        Ok((mint, history)) => watchlist.give_back(&mint, history),
        Err(e) => error!(error = %e, "a verdict crashed"),
    }
}

struct Analyst<C, S> {
    chain: C,
    store: S,
    /// `None`: paper trading is off.
    buys: Option<FilteredBuys>,
    /// `None`: nobody to tell.
    alerts: Option<AlertSender>,
    rules: Rules,
    follows_prices: bool,
    meter: Mutex<CreditMeter>,
    readers: Semaphore,
}

impl<C: ChainReader, S: AssessmentStorage> Analyst<C, S> {
    async fn assess(&self, due: Due) -> (String, History) {
        let Due {
            token,
            mut curve,
            mut history,
            is_final,
        } = due;
        if let Some(last) = curve {
            let rejecting: Option<Measured<CurveState>> =
                self.rules
                    .rejecting_curve(token.created_at, last, unix_now());
            match rejecting {
                Some(_) => curve = rejecting,
                None => self.read_chain(&token, &mut history).await,
            }
        }
        // after the last measure: one dated after `now` would be refused
        let now: u64 = unix_now();
        let observation: TokenObservation = history.observe(&token, curve, now);
        let assessment: Assessment =
            self.rules
                .judge(token.mint.clone(), observation, now, is_final);
        if let Some(buys) = &self.buys
            && !history.is_bought
        {
            history.is_bought = buys.buy(&token, &assessment).await;
        }
        if let Some(alerts) = &self.alerts
            && !history.is_announced
            && let Some(alert) = Alert::approved(&token, &assessment)
        {
            history.is_announced = alerts.send(alert);
        }
        self.save(&assessment).await;
        if self.follows_prices
            && let Some(start) = PriceStart::new(&assessment, &token.curve)
        {
            self.follow_price(&start).await;
        }
        (token.mint, history)
    }

    /// What could not be read stays unmeasured until the next verdict.
    async fn read_chain(&self, token: &NewToken, history: &mut History) {
        let Ok(_turn) = self.readers.acquire().await else {
            return; // never closed
        };
        match timeout(READING_TIMEOUT, self.read_more(token, history)).await {
            Ok(Ok(())) => {}
            Ok(Err(e)) => {
                warn!(mint = %token.mint, error = %e, "the trades of a token could not be read");
            }
            Err(_) => warn!(mint = %token.mint, "the trades of a token took too long to read"),
        }
    }

    async fn read_more(&self, token: &NewToken, history: &mut History) -> Result<(), RpcFailure> {
        if history.needs_mint() {
            if !self.can_spend() {
                return Ok(());
            }
            let account = self.chain.mint(&token.mint).await;
            self.spend_on(&account, MINT_CREDITS);
            history.set_mint(account?, unix_now());
        }
        let from_slot: Option<u64> = history.from_slot();
        let mut next: Option<String> = None;
        for _ in 0..MAX_PAGES {
            if !self.can_spend() {
                return Ok(());
            }
            let answer: Result<Page, RpcFailure> = self
                .chain
                .page(&token.curve, from_slot, next.as_deref())
                .await;
            self.spend_on(&answer, PAGE_CREDITS);
            let page: Page = answer?;
            if page.unreadable > 0 {
                warn!(mint = %token.mint, count = page.unreadable, "unreadable trades: did the event change?");
            }
            next = page.next.clone();
            history.add_page(page, &token.mint);
            if next.is_none() {
                return Ok(());
            }
        }
        debug!(mint = %token.mint, "more trades than one verdict reads");
        Ok(())
    }

    async fn save(&self, assessment: &Assessment) {
        let saved = (|| self.store.save(assessment))
            .retry(write_retry_waits(SAVE_ATTEMPTS))
            .await;
        match saved {
            Ok(()) => {
                debug!(mint = %assessment.mint, status = ?assessment.filters.status, "judged")
            }
            Err(e) => warn!(mint = %assessment.mint, error = %e, "verdict not saved"),
        }
    }

    async fn follow_price(&self, start: &PriceStart) {
        let asked: Result<(), mongodb::error::Error> = (|| self.store.follow_price(start))
            .retry(write_retry_waits(SAVE_ATTEMPTS))
            .await;
        if let Err(e) = asked {
            warn!(mint = %start.mint, error = %e, "the price of a token will not be followed");
        }
    }

    fn can_spend(&self) -> bool {
        self.with_meter(|meter| {
            let change = meter.evaluate(Utc::now());
            log_budget(change);
            meter.mode() == BudgetMode::Normal
        })
    }

    /// Counts a call that was billed, readable or not.
    fn spend_on<T>(&self, answer: &Result<T, RpcFailure>, credits: u64) {
        if !is_billed(answer) {
            return;
        }
        self.with_meter(|meter| log_budget(meter.record_credits(credits, Utc::now())));
    }

    fn used_credits(&self) -> u64 {
        self.with_meter(|meter| meter.used_credits())
    }

    fn with_meter<T>(&self, action: impl FnOnce(&mut CreditMeter) -> T) -> T {
        action(&mut self.meter.lock().unwrap_or_else(PoisonError::into_inner))
    }
}

fn log_budget(change: Option<BudgetMode>) {
    match change {
        Some(BudgetMode::Degraded) => {
            warn!("credits of the analysis spent too fast: verdicts on the curve alone for now");
        }
        Some(BudgetMode::Normal) => info!("credits of the analysis available again"),
        None => {}
    }
}

#[cfg(test)]
#[path = "analysis_tests.rs"]
mod tests;
