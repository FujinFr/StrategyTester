//! Mirror of `memecoin/api/src/modules/wallets/entities/wallet-trade.entity.ts` (collection `wallettrades`).

use chrono::{DateTime, Utc};
use memecoin_core::WalletAction;
use mongodb::bson::{self, Decimal128};
use serde::{Deserialize, Serialize};

use super::curve_snapshot::u64_to_decimal128;
use super::helius_event::WalletEventDoc;
use crate::utils::mongo::date;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WalletTradeDoc {
    pub wallet: String,
    pub signature: String,
    /// `buy` or `unclassified` (`WALLET_TRADE_KINDS`).
    pub kind: String,
    pub reason: Option<String>,
    pub mint: Option<String>,
    pub token_amount: Option<Decimal128>,
    pub token_decimals: Option<i64>,
    pub paid_lamports: Option<Decimal128>,
    pub paid_stable_units: Option<Decimal128>,
    pub traded_at: bson::DateTime,
    pub detected_at: bson::DateTime,
}

impl WalletTradeDoc {
    /// `None` when the wallet bought nothing: only what looks like a purchase is stored.
    pub fn new(
        event: &WalletEventDoc,
        wallet: &str,
        action: WalletAction,
        traded_at: DateTime<Utc>,
        detected_at: DateTime<Utc>,
    ) -> Option<Self> {
        let unclassified = Self {
            wallet: wallet.to_owned(),
            signature: event.signature.clone(),
            kind: "unclassified".to_owned(),
            reason: None,
            mint: None,
            token_amount: None,
            token_decimals: None,
            paid_lamports: None,
            paid_stable_units: None,
            traded_at: date(traded_at),
            detected_at: date(detected_at),
        };
        match action {
            WalletAction::NotABuy => None,
            WalletAction::Unclassified { mint, doubt } => Some(Self {
                mint,
                reason: Some(doubt.to_string()),
                ..unclassified
            }),
            WalletAction::Buy { mint, amount, paid } => Some(Self {
                kind: "buy".to_owned(),
                token_decimals: event.decimals_of(&mint),
                mint: Some(mint),
                token_amount: Some(u64_to_decimal128(amount)),
                paid_lamports: paid.lamports.map(u64_to_decimal128),
                paid_stable_units: paid.stable_units.map(u64_to_decimal128),
                ..unclassified
            }),
        }
    }
}
