//! What to change in the Helius account so that it follows the watched wallets.

use std::collections::BTreeSet;

use crate::integrations::helius_webhooks::{ENHANCED, Webhook};

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum WebhookChange<'a> {
    Nothing,
    Create,
    Update(&'a Webhook),
}

/// `our_url` tells our webhook from the others of the account, which are never touched. Without any
/// watched wallet our webhook stays as it is: Helius refuses an empty list, and the events of a wallet
/// that is no longer watched are ignored when they are read.
pub(crate) fn plan<'a>(
    existing: &'a [Webhook],
    our_url: &str,
    watched: &BTreeSet<String>,
) -> WebhookChange<'a> {
    if watched.is_empty() {
        return WebhookChange::Nothing;
    }
    match existing.iter().find(|webhook| webhook.url == our_url) {
        None => WebhookChange::Create,
        Some(ours) if is_current(ours, watched) => WebhookChange::Nothing,
        Some(ours) => WebhookChange::Update(ours),
    }
}

/// A secret that is not known to be ours counts as old: with the wrong one, our API refuses every event.
fn is_current(ours: &Webhook, watched: &BTreeSet<String>) -> bool {
    ours.kind == ENHANCED && ours.addresses == *watched && ours.has_our_secret
}

#[cfg(test)]
mod tests {
    use super::*;

    const OURS: &str = "https://me.example/webhooks";

    fn webhook(url: &str, kind: &str, addresses: &[&str]) -> Webhook {
        Webhook {
            id: "id".into(),
            url: url.into(),
            kind: kind.into(),
            addresses: set(addresses),
            has_our_secret: true,
        }
    }

    fn set(addresses: &[&str]) -> BTreeSet<String> {
        addresses
            .iter()
            .map(|address| (*address).to_owned())
            .collect()
    }

    #[test]
    fn a_missing_webhook_is_created_whatever_the_others_are() {
        let others = [webhook("https://other.example", ENHANCED, &["A"])];
        assert_eq!(plan(&others, OURS, &set(&["A"])), WebhookChange::Create);
        assert_eq!(plan(&[], OURS, &set(&["A"])), WebhookChange::Create);
    }

    #[test]
    fn ours_is_changed_only_when_it_differs() {
        let other = webhook("https://other.example", ENHANCED, &["X"]);
        let ours = webhook(OURS, ENHANCED, &["A", "B"]);
        let existing = [other, ours.clone()];
        assert_eq!(
            plan(&existing, OURS, &set(&["B", "A"])),
            WebhookChange::Nothing
        );
        for watched in [&["A"][..], &["A", "B", "C"], &["A", "C"]] {
            assert_eq!(
                plan(&existing, OURS, &set(watched)),
                WebhookChange::Update(&ours)
            );
        }
        let raw = [webhook(OURS, "raw", &["A"])];
        assert_eq!(
            plan(&raw, OURS, &set(&["A"])),
            WebhookChange::Update(&raw[0])
        );
        let old_secret = [Webhook {
            has_our_secret: false,
            ..webhook(OURS, ENHANCED, &["A"])
        }];
        assert_eq!(
            plan(&old_secret, OURS, &set(&["A"])),
            WebhookChange::Update(&old_secret[0])
        );
    }

    #[test]
    fn nothing_changes_without_a_watched_wallet() {
        let existing = [webhook(OURS, ENHANCED, &["A"])];
        assert_eq!(plan(&existing, OURS, &set(&[])), WebhookChange::Nothing);
        assert_eq!(plan(&[], OURS, &set(&[])), WebhookChange::Nothing);
    }
}
