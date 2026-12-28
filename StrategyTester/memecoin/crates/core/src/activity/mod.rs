//! What the trades of a token say about who trades it (spec § 5 and § 6). Pure: no I/O, no clock.
//!
//! ```text
//!  [Trade] in chain order ──► missed any? (each one must start from the reserves the last one left)
//!                                 │
//!        ┌────────────────────────┴───────────────────────┐
//!        ▼ none missed for 5 min                          ▼ none missed since the launch
//!   buyers, sellers, trades, volume, round trips     creator share, creator sales, early buys, top 10
//!        └────────────────────────┬───────────────────────┘
//!                                 ▼
//!                TokenObservation ──► filters (`evaluate`) and `score`
//! ```
//!
//! A measure the trades cannot support is `None`, so the filters quarantine it: never a guess.

mod coverage;
mod observe;
mod trade;

#[cfg(test)]
mod tests;

pub use observe::{DEFAULT_EARLY_SLOTS, observe_trades};
pub use trade::{Launch, Side, Trade, Wallet};
