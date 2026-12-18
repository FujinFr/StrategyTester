//! PumpPortal feed: parses a `subscribeNewToken` message into a [`NewTokenEvent`] (pure).

mod new_token;

pub use new_token::{NewTokenEvent, ParseError, parse_new_token};
