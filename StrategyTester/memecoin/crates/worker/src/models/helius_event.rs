//! What the worker reads of a queued Helius event: `memecoin/api/src/modules/webhooks/` (`job.entity.ts`,
//! `helius-webhook.dto.ts`). The API checked the shape; the numbers are checked again here.

use std::collections::{BTreeMap, BTreeSet};

use chrono::{DateTime, Utc};
use memecoin_core::{TokenChange, WalletChanges};
use mongodb::bson::{Bson, Document, oid::ObjectId};
use serde::de::Error;
use serde::{Deserialize, Deserializer};

/// JavaScript numbers are exact up to this one.
const MAX_EXACT: f64 = 9_007_199_254_740_991.0;

/// A job of the queue. The payload is read apart: one that cannot be read must still be closed.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct WalletJobDoc {
    #[serde(rename = "_id")]
    pub id: ObjectId,
    pub payload: Document,
    /// Tries, this one included.
    pub attempts: i64,
}

/// One transaction, as Helius describes it.
#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WalletEventDoc {
    pub signature: String,
    fee_payer: String,
    #[serde(deserialize_with = "whole_number")]
    timestamp: i64,
    #[serde(deserialize_with = "whole_number")]
    fee: i64,
    account_data: Vec<AccountData>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AccountData {
    account: String,
    #[serde(deserialize_with = "whole_number")]
    native_balance_change: i64,
    token_balance_changes: Vec<TokenBalanceChange>,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TokenBalanceChange {
    user_account: String,
    token_account: String,
    mint: String,
    raw_token_amount: RawTokenAmount,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
struct RawTokenAmount {
    #[serde(deserialize_with = "whole_number")]
    decimals: i64,
    #[serde(deserialize_with = "decimal_text")]
    token_amount: i128,
}

impl WalletEventDoc {
    pub fn traded_at(&self) -> Option<DateTime<Utc>> {
        DateTime::from_timestamp(self.timestamp, 0)
    }

    /// Every address whose balance changed: the watched wallets are among them.
    pub fn addresses(&self) -> BTreeSet<&str> {
        let accounts = self.account_data.iter().map(|data| data.account.as_str());
        let owners = self
            .token_changes()
            .map(|change| change.user_account.as_str());
        accounts.chain(owners).collect()
    }

    pub fn changes_of(&self, wallet: &str) -> WalletChanges {
        // by token account: listed under its own entry or under its owner's, it counts once
        let owned: BTreeMap<&str, &TokenBalanceChange> = self
            .token_changes()
            .filter(|change| change.user_account == wallet)
            .map(|change| (change.token_account.as_str(), change))
            .collect();
        WalletChanges {
            is_fee_payer: self.fee_payer == wallet,
            fee_lamports: u64::try_from(self.fee).unwrap_or(0),
            sol_lamports: self
                .account_data
                .iter()
                .filter(|data| data.account == wallet || owned.contains_key(data.account.as_str()))
                .map(|data| i128::from(data.native_balance_change))
                .sum(),
            tokens: owned
                .values()
                .map(|change| TokenChange {
                    mint: change.mint.clone(),
                    amount: change.raw_token_amount.token_amount,
                })
                .collect(),
        }
    }

    pub fn decimals_of(&self, mint: &str) -> Option<i64> {
        self.token_changes()
            .find(|change| change.mint == mint)
            .map(|change| change.raw_token_amount.decimals)
    }

    fn token_changes(&self) -> impl Iterator<Item = &TokenBalanceChange> {
        self.account_data
            .iter()
            .flat_map(|data| &data.token_balance_changes)
    }
}

/// The driver of the API stores a JavaScript number as an int32 or a double, by its size.
fn whole_number<'de, D: Deserializer<'de>>(deserializer: D) -> Result<i64, D::Error> {
    match Bson::deserialize(deserializer)? {
        Bson::Int32(value) => Ok(value.into()),
        Bson::Int64(value) => Ok(value),
        #[allow(clippy::cast_possible_truncation)] // whole, and within ±2^53
        Bson::Double(value) if value.fract() == 0.0 && value.abs() <= MAX_EXACT => Ok(value as i64),
        _ => Err(D::Error::custom("expected a whole number")),
    }
}

fn decimal_text<'de, D: Deserializer<'de>>(deserializer: D) -> Result<i128, D::Error> {
    String::deserialize(deserializer)?
        .parse()
        .map_err(|_| D::Error::custom("expected a whole number written as text"))
}

#[cfg(test)]
mod tests {
    use mongodb::bson::{self, doc};

    use super::*;

    const WALLET: &str = "Wallet";
    const WSOL: &str = "So11111111111111111111111111111111111111112";

    fn token(owner: &str, account: &str, mint: &str, amount: &str) -> Document {
        doc! { "userAccount": owner, "tokenAccount": account, "mint": mint,
        "rawTokenAmount": { "decimals": 6_i32, "tokenAmount": amount } }
    }

    fn event(account_data: Vec<Document>) -> Result<WalletEventDoc, bson::de::Error> {
        bson::from_document(doc! {
            "signature": "sig", "feePayer": WALLET, "timestamp": 1_800_000_000_i32, "fee": 5_000_i32,
            "nativeTransfers": [], "tokenTransfers": [], "accountData": account_data,
        })
    }

    #[test]
    fn the_sol_of_a_wallet_is_its_own_and_the_one_of_its_token_accounts() {
        let event = event(vec![
            doc! { "account": WALLET, "nativeBalanceChange": -3_000_000_000.0, "tokenBalanceChanges": [] },
            // an account opened for the token: the rent stays with the wallet
            doc! { "account": "Ata", "nativeBalanceChange": 2_039_280_i32, "tokenBalanceChanges": [token(WALLET, "Ata", "Meme", "42")] },
            doc! { "account": "Wrapped", "nativeBalanceChange": -10_i32, "tokenBalanceChanges": [token(WALLET, "Wrapped", WSOL, "-10")] },
            doc! { "account": "Curve", "nativeBalanceChange": 2_900_000_000.0, "tokenBalanceChanges": [token("Pool", "Curve", "Meme", "-42")] },
        ])
        .unwrap();
        let changes = event.changes_of(WALLET);
        assert_eq!(changes.sol_lamports, -3_000_000_000 + 2_039_280 - 10);
        assert!(changes.is_fee_payer);
        assert_eq!(changes.fee_lamports, 5_000);
        let amounts: Vec<i128> = changes.tokens.iter().map(|token| token.amount).collect();
        assert_eq!(amounts, [42, -10]);
        assert!(!event.changes_of("Pool").is_fee_payer);
        assert_eq!(event.decimals_of("Meme"), Some(6));
        let addresses: Vec<&str> = event.addresses().into_iter().collect();
        assert_eq!(addresses, ["Ata", "Curve", "Pool", WALLET, "Wrapped"]);
    }

    #[test]
    fn a_token_account_told_twice_counts_once() {
        let change = || token(WALLET, "Ata", "Meme", "42");
        let event = event(vec![
            doc! { "account": WALLET, "nativeBalanceChange": -100_i32, "tokenBalanceChanges": [change()] },
            doc! { "account": "Ata", "nativeBalanceChange": 7_i32, "tokenBalanceChanges": [change()] },
        ])
        .unwrap();
        let changes = event.changes_of(WALLET);
        assert_eq!((changes.sol_lamports, changes.tokens.len()), (-93, 1));
    }

    #[test]
    fn a_number_that_is_not_whole_is_refused() {
        for change in [
            Bson::Double(0.5),
            Bson::Double(1e300),
            Bson::Double(f64::NAN),
            Bson::Null,
            "1".into(),
        ] {
            let data = doc! { "account": WALLET, "nativeBalanceChange": change.clone(), "tokenBalanceChanges": [] };
            assert!(event(vec![data]).is_err(), "{change}");
        }
        for amount in ["", "1.5", "1e3", "x"] {
            let data = doc! { "account": "Ata", "nativeBalanceChange": 0, "tokenBalanceChanges": [token(WALLET, "Ata", "Meme", amount)] };
            assert!(event(vec![data]).is_err(), "{amount}");
        }
    }

    #[test]
    fn an_event_without_net_changes_is_refused() {
        let event = doc! { "signature": "sig", "feePayer": WALLET, "timestamp": 1, "fee": Bson::Null, "accountData": Bson::Null };
        assert!(bson::from_document::<WalletEventDoc>(event).is_err());
    }
}
