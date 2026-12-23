//! Boundary with the outside world: one folder per external service, holding its wire format
//! (pure parsers and request builders; `oembed` also sends its request). No decision is taken here.
//!
//! ```text
//!  pumpportal/     new-token events (JSON text)          ──► NewTokenEvent
//!  solana_pubsub/  accountSubscribe frames, both ways    ──► Incoming / AccountUpdate
//!  pumpfun/        Pump.fun BondingCurve account bytes   ──► DecodedCurve (CurveState)
//!  oembed/         X's public tweet lookup (HTTP)       ──► Lookup
//! ```
pub mod oembed;
pub mod pumpfun;
pub mod pumpportal;
pub mod solana_pubsub;
