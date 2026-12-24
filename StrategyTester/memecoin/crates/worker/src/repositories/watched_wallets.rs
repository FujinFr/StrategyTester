//! The wallets the operator watches. The API writes them, the worker reads them.

use std::collections::BTreeSet;
use std::future::Future;

use futures_util::TryStreamExt;
use mongodb::bson::{Document, doc};
use mongodb::error::Error;
use mongodb::{Collection, Database};
use serde::Deserialize;

use super::WATCHED_WALLETS_COLLECTION;

/// A trait, so the loop that needs the list is tested without a database.
pub trait WatchedWallets {
    fn active(&self) -> impl Future<Output = Result<BTreeSet<String>, Error>> + Send;
}

#[derive(Debug, Clone)]
pub struct MongoWatchedWallets {
    wallets: Collection<WatchedAddress>,
}

#[derive(Debug, Clone, Deserialize)]
struct WatchedAddress {
    address: String,
}

impl MongoWatchedWallets {
    pub fn new(database: &Database) -> Self {
        Self {
            wallets: database.collection(WATCHED_WALLETS_COLLECTION),
        }
    }

    /// Those of `addresses` that are watched now.
    pub(super) async fn active_among(
        &self,
        addresses: &BTreeSet<&str>,
    ) -> Result<BTreeSet<String>, Error> {
        let among: Vec<&str> = addresses.iter().copied().collect();
        self.addresses(doc! { "address": { "$in": among }, "active": true })
            .await
    }

    async fn addresses(&self, wanted: Document) -> Result<BTreeSet<String>, Error> {
        self.wallets
            .find(wanted)
            .projection(doc! { "address": 1 })
            .await?
            .map_ok(|wallet| wallet.address)
            .try_collect()
            .await
    }
}

impl WatchedWallets for MongoWatchedWallets {
    async fn active(&self) -> Result<BTreeSet<String>, Error> {
        self.addresses(doc! { "active": true }).await
    }
}
