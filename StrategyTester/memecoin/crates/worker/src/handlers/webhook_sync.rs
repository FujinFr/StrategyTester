//! Keeps the Helius webhook in line with the watched wallets (spec § 10.2).
//!
//! ```text
//!  `watchedwallets` ── every SYNC_TICK ──► same list as last time? nothing (no credit spent)
//!                                              │ no
//!                                              ▼
//!            webhooks of the account (100 credits) ──► plan (services) ──► create / update (100 credits)
//! ```
//!
//! No answer: tried again, less and less often. Refused: not before the list changes or a restart.

use std::collections::BTreeSet;
use std::time::Duration;

use mongodb::error::Error as MongoError;
use thiserror::Error;
use tokio_util::sync::CancellationToken;
use tracing::{error, info, warn};

use crate::integrations::helius_webhooks::{Webhook, WebhookFailure, Webhooks};
use crate::repositories::WatchedWallets;
use crate::services::{WebhookChange, plan};

/// Wait between two looks at the watched wallets.
pub const SYNC_TICK: Duration = Duration::from_secs(60);
/// Longest wait after failures: a try may cost 100 to 200 credits, outside the budget of the curves.
const MAX_WAIT: Duration = Duration::from_secs(3_600);

#[derive(Debug, Error)]
enum SyncFailure {
    #[error("the watched wallets were not read: {0}")]
    Wallets(#[from] MongoError),
    #[error("Helius: {0}")]
    Helius(#[from] WebhookFailure),
}

/// Runs until `cancel`. `our_url` is the address of our route, as Helius reaches it.
pub async fn run_webhook_sync(
    wallets: impl WatchedWallets,
    webhooks: impl Webhooks,
    our_url: &str,
    cancel: &CancellationToken,
) {
    let mut synced: Option<BTreeSet<String>> = None;
    let mut wait: Duration = SYNC_TICK;
    let work = async {
        loop {
            match sync(&wallets, &webhooks, our_url, synced.as_ref()).await {
                Ok(watched) => {
                    synced = Some(watched);
                    wait = SYNC_TICK;
                }
                Err(e) => {
                    wait = (wait * 2).min(MAX_WAIT);
                    warn!(error = %e, retry_in = ?wait, "the Helius webhook was not updated");
                }
            }
            tokio::time::sleep(wait).await;
        }
    };
    tokio::select! {
        _ = cancel.cancelled() => {}
        () = work => {}
    }
}

/// The list that is dealt with from now on. Helius is asked only when it is not `synced`.
async fn sync(
    wallets: &impl WatchedWallets,
    webhooks: &impl Webhooks,
    our_url: &str,
    synced: Option<&BTreeSet<String>>,
) -> Result<BTreeSet<String>, SyncFailure> {
    let watched: BTreeSet<String> = wallets.active().await?;
    if watched.is_empty() || synced == Some(&watched) {
        return Ok(watched);
    }
    match change(webhooks, our_url, &watched).await {
        Ok(()) => info!(
            wallets = watched.len(),
            "Helius follows the watched wallets"
        ),
        Err(e) if e.is_refusal() => {
            error!(error = %e, "Helius refused: the webhook stays as it is until the list changes");
        }
        Err(e) => return Err(e.into()),
    }
    Ok(watched)
}

async fn change(
    webhooks: &impl Webhooks,
    our_url: &str,
    watched: &BTreeSet<String>,
) -> Result<(), WebhookFailure> {
    let existing: Vec<Webhook> = webhooks.all().await?;
    match plan(&existing, our_url, watched) {
        WebhookChange::Nothing => Ok(()),
        WebhookChange::Create => webhooks.create(our_url, watched).await,
        WebhookChange::Update(ours) => webhooks.update(ours, watched).await,
    }
}

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use super::*;

    const OURS: &str = "https://me.example/webhooks";

    type Shared<T> = Arc<Mutex<T>>;

    #[derive(Clone, Default)]
    struct FakeWallets(Shared<BTreeSet<String>>);

    impl WatchedWallets for FakeWallets {
        async fn active(&self) -> Result<BTreeSet<String>, MongoError> {
            Ok(self.0.lock().unwrap().clone())
        }
    }

    /// An account that does what it is told, or refuses everything.
    #[derive(Clone, Default)]
    struct FakeHelius {
        account: Shared<Vec<Webhook>>,
        calls: Shared<Vec<&'static str>>,
        refuses: Option<u16>,
    }

    impl FakeHelius {
        fn called(&self, call: &'static str) -> Result<(), WebhookFailure> {
            self.calls.lock().unwrap().push(call);
            self.refuses
                .map_or(Ok(()), |status| Err(WebhookFailure::Status(status)))
        }
    }

    impl Webhooks for FakeHelius {
        async fn all(&self) -> Result<Vec<Webhook>, WebhookFailure> {
            self.called("all")?;
            Ok(self.account.lock().unwrap().clone())
        }
        async fn create(
            &self,
            url: &str,
            addresses: &BTreeSet<String>,
        ) -> Result<(), WebhookFailure> {
            self.called("create")?;
            self.account.lock().unwrap().push(Webhook {
                id: "1".into(),
                url: url.into(),
                kind: "enhanced".into(),
                addresses: addresses.clone(),
                has_our_secret: true,
            });
            Ok(())
        }
        async fn update(
            &self,
            webhook: &Webhook,
            addresses: &BTreeSet<String>,
        ) -> Result<(), WebhookFailure> {
            self.called("update")?;
            let mut account = self.account.lock().unwrap();
            let ours = account
                .iter_mut()
                .find(|known| known.id == webhook.id)
                .unwrap();
            ours.addresses.clone_from(addresses);
            Ok(())
        }
    }

    fn set(addresses: &[&str]) -> BTreeSet<String> {
        addresses
            .iter()
            .map(|address| (*address).to_owned())
            .collect()
    }

    /// Gives the watch list each of these values in turn, a few ticks each.
    async fn follow(helius: &FakeHelius, lists: &[&[&str]]) {
        let wallets = FakeWallets::default();
        let cancel = CancellationToken::new();
        *wallets.0.lock().unwrap() = set(lists[0]);
        tokio::join!(
            run_webhook_sync(wallets.clone(), helius.clone(), OURS, &cancel),
            async {
                for list in lists {
                    *wallets.0.lock().unwrap() = set(list);
                    tokio::time::sleep(SYNC_TICK * 3).await;
                }
                cancel.cancel();
            }
        );
    }

    #[tokio::test(start_paused = true)]
    async fn helius_is_asked_only_when_the_list_changes() {
        let helius = FakeHelius::default();
        follow(&helius, &[&["A"], &["A", "B"], &[], &["A", "B"]]).await;
        let calls = helius.calls.lock().unwrap();
        // the last time the webhook already has the right list: read, not written
        assert_eq!(*calls, ["all", "create", "all", "update", "all"]);
        assert_eq!(
            helius.account.lock().unwrap()[0].addresses,
            set(&["A", "B"])
        );
    }

    #[tokio::test(start_paused = true)]
    async fn without_a_watched_wallet_helius_is_never_asked() {
        let helius = FakeHelius::default();
        follow(&helius, &[&[]]).await;
        assert!(helius.calls.lock().unwrap().is_empty());
    }

    #[tokio::test(start_paused = true)]
    async fn a_refusal_waits_for_another_list() {
        let helius = FakeHelius {
            refuses: Some(401),
            ..FakeHelius::default()
        };
        follow(&helius, &[&["A"], &["A", "B"]]).await;
        assert_eq!(*helius.calls.lock().unwrap(), ["all", "all"]);
    }

    #[tokio::test(start_paused = true)]
    async fn an_outage_is_tried_again_less_and_less_often() {
        let helius = FakeHelius {
            refuses: Some(429),
            ..FakeHelius::default()
        };
        let cancel = CancellationToken::new();
        let wallets = FakeWallets(Arc::new(Mutex::new(set(&["A"]))));
        tokio::join!(
            run_webhook_sync(wallets, helius.clone(), OURS, &cancel),
            async {
                tokio::time::sleep(Duration::from_secs(24 * 3_600)).await;
                cancel.cancel();
            }
        );
        let tries = helius.calls.lock().unwrap().len();
        // 2, 4, 8, 16, 32 min, then every hour: 100 credits each if they are billed
        assert_eq!(tries, 28);
    }
}
