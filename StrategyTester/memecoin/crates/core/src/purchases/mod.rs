//! Did a watched wallet buy a token in this transaction? (spec § 10.2) Pure: no I/O.
//!
//! ```text
//!  net changes of the wallet ──► gained no token, or gave nothing for it ──► NotABuy   (sale, transfer, gift)
//!   (SOL, tokens, fee)      ──► one token gained, SOL or stablecoin given ──► Buy
//!                           ──► anything else that looks like a purchase  ──► Unclassified(why)
//! ```
//!
//! Only net changes are read, never the label a provider puts on the transaction: swaps on the curve
//! are often mislabelled.

mod classify;

#[cfg(test)]
mod tests;

pub use classify::{
    Doubt, MIN_PAID_LAMPORTS, Payment, TokenChange, WalletAction, WalletChanges, classify,
};
