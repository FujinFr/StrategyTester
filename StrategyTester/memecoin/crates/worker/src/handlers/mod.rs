mod ingest;

pub use ingest::{IngestConfig, SINK_ATTEMPTS, SINK_TIMEOUT, SUBSCRIBE_NEW_TOKEN, run_ingestion};
