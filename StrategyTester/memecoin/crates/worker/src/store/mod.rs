//! MongoDB side: the serde mirror of the Mongoose `Token` entity and the sink that writes it.
//!
//! **Schema and indexes belong to the API**: its Mongoose models are the source of truth and it
//! calls `syncIndexes` at start-up. The worker creates NO index and NO collection itself.

mod indexes;
mod mongo_sink;
mod token;
mod wait;

pub(crate) use indexes::{SNAPSHOTS_COLLECTION, TOKENS_COLLECTION};
pub use indexes::{unique_mint_index_exists, unique_snapshot_index_exists};
pub use mongo_sink::MongoTokenSink;
pub use token::{TokenDoc, TokenStatus};
pub use wait::{Readiness, WaitSchedule, wait_until_ready};
