//! Rules and orchestration, pure: no socket, no driver, no clock of their own (the caller passes
//! `now`), so every rule is tested with plain values.
//!
//! ```text
//!  breaker        SinkBreaker      stops waiting on a database that is down (Gate: Write | Skip)
//!  curve_tracker  Tracker          which tokens to follow; subscribe / write / unsubscribe actions
//!  heartbeat      Heartbeat        when to ping a websocket, when to call it dead
//!  credit_meter   CreditMeter      Helius credits used this month -> BudgetMode (Normal | Degraded)
//!  history        History          the trades of a token, read page by page, and what they measure
//!  watchlist      Watchlist        when each new token is judged, until its last verdict
//!  assessment     Rules            measures -> filters + score = Assessment
//!  price_follow   Followed         the price of a judged token 1 min, 5 min, 1 h and 24 h later
//!  market_hype    hype_input       stored counts -> the hourly series the hype compares
//!  alerts         Alert            what is worth a message to the operator, and its words
//!  webhook_plan   plan             the change that makes Helius follow the watched wallets
//! ```
mod alerts;
mod assessment;
mod breaker;
mod credit_meter;
mod curve_tracker;
mod heartbeat;
mod history;
mod market_hype;
mod price_follow;
mod watchlist;
mod webhook_plan;

pub use alerts::Alert;
pub use assessment::{Assessment, Rules};
pub use breaker::BreakerConfig;
pub(crate) use breaker::{Gate, SinkBreaker};
pub use credit_meter::{BudgetMode, CreditMeter};
pub use curve_tracker::{Action, REPEAT_AFTER, Snapshot, Tracker, TrackerStats};
pub(crate) use heartbeat::{Beat, Heartbeat};
pub use history::History;
pub use market_hype::{Aged, HISTORY_HOURS, SLOT_MINUTES, hype_input};
pub use price_follow::{Followed, HORIZONS, Horizon, Outcome, PriceStart, Step};
pub use watchlist::{Due, NewToken, Schedule, Watchlist};
pub(crate) use webhook_plan::{WebhookChange, plan};
