//! memecoin-core — the pure heart of the module (the Rust twin of engine/).
//! No network, no database, no async: modules are added here as they are written.

pub mod curve;
pub mod error;

pub use curve::{BuyQuote, CurveState, FeeBps, SellQuote};
pub use error::{CoreError, Result};
