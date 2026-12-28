//! Keeps the hype of the market up to date in the database, where the API reads it.

use std::time::Duration;

use chrono::{DateTime, Utc};
use memecoin_core::{HypeInput, HypeReport, hype};
use thiserror::Error;
use tokio::time::{Interval, MissedTickBehavior};
use tokio_util::sync::CancellationToken;
use tracing::{info, warn};

use crate::integrations::hyperliquid::{DailyPrices, PriceFailure, SolPrices};
use crate::models::MarketHypeDoc;
use crate::repositories::MongoHypeStore;
use crate::services::{Aged, hype_input};

/// Time between two reports.
pub const HYPE_EVERY: Duration = Duration::from_secs(5 * 60);

/// Why a report was not updated.
#[derive(Debug, Error)]
pub enum HypeFailure {
    #[error("price of SOL: {0}")]
    Price(#[from] PriceFailure),
    #[error("database: {0}")]
    Database(#[from] mongodb::error::Error),
}

/// Refreshes the report at the start, then every [`HYPE_EVERY`], until `cancel`. A failure is logged
/// and the previous report stays: its `computedAt` tells its age.
pub async fn run_market_hype(
    store: MongoHypeStore,
    prices: impl SolPrices,
    cancel: &CancellationToken,
) {
    let mut ticks: Interval = tokio::time::interval(HYPE_EVERY);
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    loop {
        tokio::select! {
            _ = cancel.cancelled() => return,
            _ = ticks.tick() => {}
        }
        let refreshed = tokio::select! {
            _ = cancel.cancelled() => return,
            refreshed = refresh_hype(&store, &prices, Utc::now()) => refreshed,
        };
        match refreshed {
            Ok(report) => info!(score = report.score, "market hype updated"),
            Err(e) => warn!(error = %e, "market hype not updated"),
        }
    }
}

/// Measures the market, grades it and replaces the report.
pub async fn refresh_hype(
    store: &MongoHypeStore,
    prices: &impl SolPrices,
    now: DateTime<Utc>,
) -> Result<MarketHypeDoc, HypeFailure> {
    let prices: DailyPrices = prices.daily(now).await?;
    let (creations, volumes): (Vec<Aged>, Vec<Aged>) =
        tokio::try_join!(store.creations(now), store.volumes(now))?;
    let input: HypeInput = hype_input(prices, &creations, &volumes);
    let report: HypeReport = hype(&input);
    let document = MarketHypeDoc::new(&report, now);
    store.save(&document).await?;
    Ok(document)
}
