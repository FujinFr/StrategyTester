//! All MongoDB access of the worker, and the start-up checks on its indexes. **Schema and indexes
//! belong to the API** (Mongoose + `syncIndexes`): the worker creates NO index and NO collection.
//!
//! ```text
//!  TokenSink (trait) ◄── MongoTokenSink          `tokens`          upsert on `mint`, `$setOnInsert`
//!  SnapshotSink (trait) ◄── MongoSnapshotWriter  `curvesnapshots`  insert, unique `{token, capturedAt}`
//!  unique_*_index_exists                         start-up guards (refuse to run without the index)
//!  wait_until_ready                              bounded wait for a start-up condition
//! ```
mod curve_snapshots;
mod indexes;
mod snapshot_sink;
mod token_sink;
mod tokens;
mod wait;

pub use curve_snapshots::{MongoSnapshotWriter, WriteError, WriteOutcome};
pub(crate) use indexes::{SNAPSHOTS_COLLECTION, TOKENS_COLLECTION};
pub use indexes::{unique_mint_index_exists, unique_snapshot_index_exists};
pub use snapshot_sink::SnapshotSink;
pub use token_sink::{RecordOutcome, SinkError, TokenSink};
pub use tokens::MongoTokenSink;
pub use wait::{Readiness, WaitSchedule, wait_until_ready};
