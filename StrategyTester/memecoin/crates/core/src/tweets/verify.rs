//! The checks of spec § 10.4, from the answer of X to the report.

use super::handle::Handle;
use super::mention::{TokenMention, find_mention};
use super::report::{Finding, TweetReport, Verdict};
use super::url::TweetRef;

/// What X answered about a tweet.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Lookup {
    /// The tweet exists.
    Found {
        /// Its real author.
        author: Handle,
        /// Its text, as plain text.
        text: String,
    },
    /// X said it does not exist: an answer, unlike `Unavailable`.
    NotFound,
    /// No usable answer. Never read as "it does not exist", nor as "it exists".
    Unavailable,
}

/// The X account a token announces in its metadata.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Announced {
    /// This one.
    Account(Handle),
    /// None: no profile link, or no token.
    Nobody,
    /// The metadata could not be read. Never taken for "none".
    Unavailable,
}

/// What the tweet is compared with.
#[derive(Debug, Clone, Copy)]
pub struct TweetClaim<'a> {
    /// The tweet, with the account written in its link.
    pub tweet: &'a TweetRef,
    /// Account announced by the token (its profile link, never the link of a tweet).
    pub announced: &'a Announced,
    /// Accounts trusted by the operator, hence worth imitating.
    pub known_accounts: &'a [Handle],
    /// The token the tweet is supposed to be about; `None` for a tweet checked alone.
    pub token: Option<TokenClaim<'a>>,
    /// The tweet existed at a former check.
    pub was_found_before: bool,
}

/// The token a tweet is supposed to be about.
#[derive(Debug, Clone, Copy)]
pub struct TokenClaim<'a> {
    /// Base58 address.
    pub mint: &'a str,
    /// Ticker, with or without `$`; empty when unknown.
    pub ticker: &'a str,
    /// Creation, in Unix milliseconds; `None` when unknown.
    pub created_at_ms: Option<u64>,
}

/// Runs every check the answer of X allows.
pub fn verify(lookup: &Lookup, claim: &TweetClaim<'_>) -> TweetReport {
    let findings = match lookup {
        Lookup::NotFound if claim.was_found_before => vec![Finding::DeletedSince],
        Lookup::NotFound => vec![Finding::NotFound],
        Lookup::Unavailable => vec![Finding::LookupFailed],
        Lookup::Found { author, text } => check_found(author, text, claim),
    };
    let verdict = findings
        .iter()
        .map(Finding::verdict)
        .max()
        .unwrap_or(Verdict::Unverifiable);
    TweetReport { verdict, findings }
}

fn check_found(author: &Handle, text: &str, claim: &TweetClaim<'_>) -> Vec<Finding> {
    let mut findings = vec![check_author(author, claim)];
    findings.extend(
        author
            .imitates(claim.known_accounts)
            .map(|known| Finding::Imitates {
                author: author.clone(),
                known: known.clone(),
            }),
    );
    if let Some(token) = &claim.token {
        findings.extend(check_date(claim.tweet, token));
        findings.push(check_mention(text, token));
    }
    findings
}

/// Only the operator can answer for the author: the creator of a token announces whom they want. The
/// account written in the tweet link can only accuse: a bot's link names the bot, which proves nothing.
fn check_author(author: &Handle, claim: &TweetClaim<'_>) -> Finding {
    let author = author.clone();
    let wrong_name_in_link = claim.tweet.handle.as_ref().filter(|name| **name != author);
    let is_announced = matches!(claim.announced, Announced::Account(name) if *name == author);
    let is_trusted = claim.known_accounts.contains(&author);
    let is_accused = !is_announced && wrong_name_in_link.is_some();
    match (claim.announced, wrong_name_in_link) {
        _ if is_trusted && !is_accused => Finding::AuthorKnown { author },
        _ if is_announced => Finding::AuthorAnnouncedOnly { author },
        (Announced::Account(announced), _) | (_, Some(announced)) => Finding::AuthorDiffers {
            announced: announced.clone(),
            author,
        },
        (Announced::Nobody, None) => Finding::AuthorUnknown { author },
        (Announced::Unavailable, None) => Finding::AnnouncedUnread { author },
    }
}

/// Nothing without both dates (a tweet too old carries none).
fn check_date(tweet: &TweetRef, token: &TokenClaim<'_>) -> Option<Finding> {
    let posted_at_ms = tweet.posted_at_ms()?;
    let created_at_ms = token.created_at_ms?;
    let secs = posted_at_ms.abs_diff(created_at_ms) / 1_000;
    Some(if posted_at_ms < created_at_ms {
        Finding::PostedBeforeToken { secs }
    } else {
        Finding::PostedAfterToken { secs }
    })
}

fn check_mention(text: &str, token: &TokenClaim<'_>) -> Finding {
    match find_mention(text, token.mint, token.ticker) {
        TokenMention::Address => Finding::MentionsToken,
        TokenMention::TickerOnly => Finding::MentionsTickerOnly,
        TokenMention::Absent => Finding::DoesNotMentionToken,
        TokenMention::LookAlike { address } => Finding::LookAlikeAddress { address },
    }
}
