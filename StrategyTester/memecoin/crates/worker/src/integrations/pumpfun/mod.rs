//! Pump.fun on chain: where the `BondingCurve` account of a token is, and its bytes decoded into a
//! `CurveState` (pure).

pub mod bonding_curve;
mod curve_address;

pub use bonding_curve::{DecodeError, DecodedCurve, PUMP_PROGRAM_ID, decode_bonding_curve};
pub use curve_address::curve_address;
