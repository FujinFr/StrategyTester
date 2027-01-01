//! Pump.fun on chain: where the `BondingCurve` account of a token is, and its bytes decoded into a
//! `CurveState`; the trades a transaction logged (pure).

pub mod bonding_curve;
mod curve_address;
mod trade_event;

#[cfg(test)]
pub(crate) use bonding_curve::DISCRIMINATOR;
pub use bonding_curve::{DecodeError, DecodedCurve, PUMP_PROGRAM_ID, decode_bonding_curve};
pub use curve_address::curve_address;
pub use trade_event::{LoggedTrades, TradeEvent, trades_in_logs};
