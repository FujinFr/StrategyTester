//! Discovery of new tokens: parse the PumpPortal feed, keep the connection alive, hand each
//! token to a [`TokenSink`].

mod breaker;
mod event;
mod run;
mod sink;

pub use breaker::BreakerConfig;
pub use event::{NewTokenEvent, ParseError, parse_new_token};
pub use run::{IngestConfig, SINK_ATTEMPTS, SINK_TIMEOUT, SUBSCRIBE_NEW_TOKEN, run_ingestion};
pub use sink::{RecordOutcome, SinkError, TokenSink};
