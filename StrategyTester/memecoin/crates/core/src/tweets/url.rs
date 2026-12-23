//! Reading the links found in token metadata, without any network call.

use thiserror::Error;

use super::handle::Handle;

const HOSTS: [&str; 6] = [
    "x.com",
    "www.x.com",
    "mobile.x.com",
    "twitter.com",
    "www.twitter.com",
    "mobile.twitter.com",
];

/// First path segments that are pages of X, not accounts (`/i/communities/…` is common in token metadata).
const PAGES: [&str; 22] = [
    "about",
    "bookmarks",
    "communities",
    "compose",
    "explore",
    "hashtag",
    "home",
    "i",
    "intent",
    "jobs",
    "lists",
    "login",
    "messages",
    "notifications",
    "premium",
    "privacy",
    "search",
    "settings",
    "share",
    "signup",
    "topics",
    "tos",
];

/// Milliseconds between the Unix epoch and the origin of the snowflake ids.
const SNOWFLAKE_EPOCH_MS: u64 = 1_288_834_974_657;
/// Low bits of a snowflake: machine and sequence, not time.
const SNOWFLAKE_TIME_SHIFT: u32 = 22;
/// Before November 2010 the ids were a plain counter, still under this value: they hold no date.
const FIRST_DATED_ID: u64 = 30_000_000_000;

/// Why a link is not a tweet.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Error)]
pub enum TweetUrlError {
    /// Not an `http(s)` link to X.
    #[error("not a link to x.com or twitter.com")]
    NotX,
    /// A link to X, but to a profile, a community, a search…
    #[error("a link to X, but not to a tweet")]
    NotATweet,
    /// The id is not a positive number of 63 bits.
    #[error("the tweet id is not valid")]
    InvalidId,
}

/// A tweet as its link designates it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TweetRef {
    /// Numeric id: the only part of the link X looks at.
    pub id: u64,
    /// Account written in the link. A **claim**: X answers with the real author whatever is written here.
    pub handle: Option<Handle>,
}

impl TweetRef {
    /// When the tweet was posted (Unix milliseconds), read from its id. `None` for an id older than the dated ones.
    pub fn posted_at_ms(&self) -> Option<u64> {
        (self.id >= FIRST_DATED_ID)
            .then_some((self.id >> SNOWFLAKE_TIME_SHIFT) + SNOWFLAKE_EPOCH_MS)
    }

    /// The link rebuilt from the id alone: nothing a stranger wrote reaches the request.
    pub fn canonical_url(&self) -> String {
        format!("https://x.com/i/status/{}", self.id)
    }
}

/// Reads `x.com/<account>/status/<id>`, `/i/status/<id>` and `/i/web/status/<id>`, whatever follows the id.
pub fn parse_tweet_url(url: &str) -> Result<TweetRef, TweetUrlError> {
    let segments = path_segments(url).ok_or(TweetUrlError::NotX)?;
    let (handle, id) = match segments.as_slice() {
        [first, "web", "status" | "statuses", id, ..] if is_nobody(first) => (None, id),
        [first, "status" | "statuses", id, ..] if is_nobody(first) => (None, id),
        [account, "status" | "statuses", id, ..] => (Handle::new(account), id),
        _ => return Err(TweetUrlError::NotATweet),
    };
    Ok(TweetRef {
        id: parse_tweet_id(id)?,
        handle,
    })
}

/// `/i/` is X's own prefix, not an account.
fn is_nobody(segment: &str) -> bool {
    segment.eq_ignore_ascii_case("i")
}

/// The account a profile link points to. A tweet link gives `None`: the name written there comes with the
/// tweet, so comparing the tweet with it would prove nothing.
pub fn parse_profile_url(url: &str) -> Option<Handle> {
    let segments = path_segments(url)?;
    let [account] = segments.as_slice() else {
        return None;
    };
    if PAGES.iter().any(|page| page.eq_ignore_ascii_case(account)) {
        return None;
    }
    Handle::new(account)
}

/// The non-empty path segments of a link to X; `None` for any other host. The host must match
/// exactly: `x.com.evil.io` and `x.com@evil.io` are other sites.
fn path_segments(url: &str) -> Option<Vec<&str>> {
    let (scheme, rest) = url.trim().split_once("://")?;
    if !scheme.eq_ignore_ascii_case("https") && !scheme.eq_ignore_ascii_case("http") {
        return None;
    }
    let without_query = rest.split(['?', '#']).next()?;
    let mut segments = without_query.split('/');
    let host = segments.next()?;
    HOSTS
        .iter()
        .any(|known| known.eq_ignore_ascii_case(host))
        .then(|| segments.filter(|segment| !segment.is_empty()).collect())
}

/// A tweet id written in decimal. Digits only: `parse` alone would also accept `+20`.
pub fn parse_tweet_id(text: &str) -> Result<u64, TweetUrlError> {
    if !text.bytes().all(|b| b.is_ascii_digit()) {
        return Err(TweetUrlError::InvalidId);
    }
    // 63 bits: the sign bit of a snowflake is never used
    match text.parse::<i64>() {
        Ok(id) if id > 0 => Ok(id.unsigned_abs()),
        _ => Err(TweetUrlError::InvalidId),
    }
}
