//! The queue of the events Helius sent, and the trades read from them.

use std::collections::BTreeSet;
use std::future::Future;
use std::time::Duration;

use chrono::{DateTime, Utc};
use futures_util::TryStreamExt;
use mongodb::bson::{Bson, Document, doc};
use mongodb::error::Error;
use mongodb::options::ReturnDocument;
use mongodb::{Collection, Database};
use serde::Deserialize;

use super::{JOBS_COLLECTION, WALLET_TRADES_COLLECTION, WATCHED_WALLETS_COLLECTION};
use crate::models::{WalletJobDoc, WalletTradeDoc};
use crate::utils::mongo::{date, is_duplicate_key};

/// How long a taken job stays hidden: if the worker dies meanwhile, it comes back.
pub const WALLET_JOB_LEASE: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum JobOutcome {
    Done,
    /// Given up, and why.
    Failed(String),
}

/// What the wallet events need from the database. A trait, so the loop is tested without one.
pub trait WalletJobs {
    /// Takes the oldest due job, hidden from the next call for [`WALLET_JOB_LEASE`].
    fn take_due(
        &self,
        now: DateTime<Utc>,
    ) -> impl Future<Output = Result<Option<WalletJobDoc>, Error>> + Send;

    /// Those of `addresses` that are watched now.
    fn watched(
        &self,
        addresses: &BTreeSet<&str>,
    ) -> impl Future<Output = Result<Vec<String>, Error>> + Send;

    /// Stores a trade; one already there is left as it is.
    fn record(&self, trade: &WalletTradeDoc) -> impl Future<Output = Result<(), Error>> + Send;

    fn close(
        &self,
        job: &WalletJobDoc,
        outcome: &JobOutcome,
        now: DateTime<Utc>,
    ) -> impl Future<Output = Result<(), Error>> + Send;
}

#[derive(Debug, Clone)]
pub struct MongoWalletJobs {
    jobs: Collection<WalletJobDoc>,
    wallets: Collection<WatchedAddress>,
    trades: Collection<WalletTradeDoc>,
}

#[derive(Debug, Clone, Deserialize)]
struct WatchedAddress {
    address: String,
}

impl MongoWalletJobs {
    pub fn new(database: &Database) -> Self {
        Self {
            jobs: database.collection(JOBS_COLLECTION),
            wallets: database.collection(WATCHED_WALLETS_COLLECTION),
            trades: database.collection(WALLET_TRADES_COLLECTION),
        }
    }
}

impl WalletJobs for MongoWalletJobs {
    async fn take_due(&self, now: DateTime<Utc>) -> Result<Option<WalletJobDoc>, Error> {
        let due = doc! { "status": "pending", "nextAttemptAt": { "$lte": date(now) }, "kind": "walletEvent" };
        let taken = doc! {
            "$set": { "nextAttemptAt": date(now + WALLET_JOB_LEASE) }, "$inc": { "attempts": 1 },
        };
        self.jobs
            .find_one_and_update(due, taken)
            .sort(doc! { "nextAttemptAt": 1 })
            .return_document(ReturnDocument::After)
            .await
    }

    async fn watched(&self, addresses: &BTreeSet<&str>) -> Result<Vec<String>, Error> {
        let among: Vec<&str> = addresses.iter().copied().collect();
        let found: Vec<WatchedAddress> = self
            .wallets
            .find(doc! { "address": { "$in": among }, "active": true })
            .projection(doc! { "address": 1 })
            .await?
            .try_collect()
            .await?;
        Ok(found.into_iter().map(|wallet| wallet.address).collect())
    }

    async fn record(&self, trade: &WalletTradeDoc) -> Result<(), Error> {
        match self.trades.insert_one(trade).await {
            Err(e) if !is_duplicate_key(&e) => Err(e),
            _ => Ok(()),
        }
    }

    async fn close(
        &self,
        job: &WalletJobDoc,
        outcome: &JobOutcome,
        now: DateTime<Utc>,
    ) -> Result<(), Error> {
        let (status, error) = match outcome {
            JobOutcome::Done => ("done", Bson::Null),
            JobOutcome::Failed(why) => ("failed", why.as_str().into()),
        };
        // still pending: after its lease another try may have closed it
        let open: Document = doc! { "_id": job.id, "status": "pending" };
        let closed = doc! { "$set": { "status": status, "error": error, "finishedAt": date(now) } };
        self.jobs.update_one(open, closed).await.map(|_| ())
    }
}
