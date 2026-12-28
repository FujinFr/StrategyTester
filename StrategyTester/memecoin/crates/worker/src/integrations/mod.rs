//! Boundary with the outside world: one folder per external service, holding its wire format
//! (pure parsers and request builders; `oembed`, `ipfs` and `solana_rpc` also send their request). No decision is taken here.
//!
//! ```text
//!  pumpportal/     new-token events (JSON text)          ──► NewTokenEvent
//!  solana_pubsub/  accountSubscribe frames, both ways    ──► Incoming / AccountUpdate
//!  solana_rpc/     transactions and mint over HTTP       ──► Page / MintAccount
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
pub mod solana_rpc;
mod tls;

pub use tls::choose_tls_provider;
