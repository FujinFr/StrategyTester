//! Is this tweet what it claims to be? (spec § 10.4). Pure: the network answer is an input.
//!
//! ```text
//!  URL ──► parse_tweet_url ──► TweetRef {id, handle}     (no network: a bad URL stops here)
//!                                  │ the worker asks oEmbed
//!                                  ▼
//!  Lookup (Found / NotFound / Unavailable) + TweetClaim ──► verify ──► TweetReport
//!                                                            verdict = the worst finding
//! ```
//!
//! Tweets and token metadata are written by strangers: they are compared, never obeyed.

mod handle;
mod mention;
mod report;
mod url;
mod verify;

#[cfg(test)]
mod tests;

pub use handle::Handle;
pub use mention::{TokenMention, find_mention};
pub use report::{Finding, TweetReport, Verdict};
pub use url::{TweetRef, TweetUrlError, parse_profile_url, parse_tweet_id, parse_tweet_url};
pub use verify::{Announced, Lookup, TokenClaim, TweetClaim, verify};
