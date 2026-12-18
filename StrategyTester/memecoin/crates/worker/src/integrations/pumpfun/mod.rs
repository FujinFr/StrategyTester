//! Pump.fun on-chain layout: decodes the bytes of a `BondingCurve` account into a `CurveState` (pure).

pub mod bonding_curve;

pub use bonding_curve::{DecodeError, DecodedCurve, PUMP_PROGRAM_ID, decode_bonding_curve};
