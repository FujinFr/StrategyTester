//! The queue of the events Helius sent, and the trades read from them.

use std::collections::BTreeSet;
use std::future::Future;
use std::time::Duration;

use chrono::{DateTime, Utc};
use mongodb::bson::{Bson, Document, doc};
use mongodb::error::Error;
use mongodb::options::ReturnDocument;
use mongodb::{Collection, Database};

use super::{JOBS_COLLECTION, MongoWatchedWallets, WALLET_TRADES_COLLECTION};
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
    ) -> impl Future<Output = Result<BTreeSet<String>, Error>> + Send;

    /// Stores a trade. `false`: it was already there, and is left as it is.
    fn record(&self, trade: &WalletTradeDoc) -> impl Future<Output = Result<bool, Error>> + Send;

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
    wallets: MongoWatchedWallets,
    trades: Collection<WalletTradeDoc>,
}

impl MongoWalletJobs {
    pub fn new(database: &Database) -> Self {
        Self {
            jobs: database.collection(JOBS_COLLECTION),
            wallets: MongoWatchedWallets::new(database),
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

    async fn watched(&self, addresses: &BTreeSet<&str>) -> Result<BTreeSet<String>, Error> {
        self.wallets.active_among(addresses).await
    }

    async fn record(&self, trade: &WalletTradeDoc) -> Result<bool, Error> {
        match self.trades.insert_one(trade).await {
            Ok(_) => Ok(true),
            Err(e) if is_duplicate_key(&e) => Ok(false),
            Err(e) => Err(e),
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
