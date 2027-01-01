//! Boundary with the outside world: one folder per external service, holding its wire format
//! (pure parsers and request builders; `oembed`, `ipfs`, `hyperliquid`, `solana_rpc`, `helius_webhooks` and `telegram` also send their request). No decision is taken here.
//!
//! ```text
//!  pumpportal/     new-token events (JSON text)          ──► NewTokenEvent
//!  solana_pubsub/  accountSubscribe frames, both ways    ──► Incoming / AccountUpdate
//!  solana_rpc/     transactions and mint over HTTP       ──► Page / MintAccount
//!  pumpfun/        Pump.fun BondingCurve account bytes   ──► DecodedCurve (CurveState)
//!  oembed/         X's public tweet lookup (HTTP)       ──► Lookup
//!  helius_webhooks/ the webhooks of the account (HTTP)  ──► Webhook
//!  telegram/       messages to the operator (HTTP)     ◄── text
//!  hyperliquid/    daily price of SOL (HTTP)           ──► DailyPrices
//!  ipfs/           metadata JSON of a token (HTTP)      ──► Announced (its X account)
//! ```
pub mod helius_webhooks;
mod http;
pub mod hyperliquid;
pub mod ipfs;
pub mod oembed;
pub mod pumpfun;
pub mod pumpportal;
pub mod solana_pubsub;
pub mod solana_rpc;
pub mod telegram;
mod tls;

pub use tls::choose_tls_provider;
