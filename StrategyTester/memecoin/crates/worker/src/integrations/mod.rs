//! Boundary with the outside world: one folder per external service, holding its wire format
//! (pure parsers and request builders; `oembed` and `ipfs` also send their request). No decision is taken here.
//!
//! ```text
//!  pumpportal/     new-token events (JSON text)          ──► NewTokenEvent
//!  solana_pubsub/  accountSubscribe frames, both ways    ──► Incoming / AccountUpdate
//!  pumpfun/        Pump.fun BondingCurve account bytes   ──► DecodedCurve (CurveState)
//!  oembed/         X's public tweet lookup (HTTP)       ──► Lookup
//!  ipfs/           metadata JSON of a token (HTTP)      ──► Announced (its X account)
//! ```
mod http;
pub mod ipfs;
pub mod oembed;
pub mod pumpfun;
pub mod pumpportal;
pub mod solana_pubsub;
