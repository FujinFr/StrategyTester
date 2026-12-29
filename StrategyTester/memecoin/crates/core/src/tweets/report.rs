//! The verdict and every finding behind it.

use std::fmt;

use super::handle::Handle;

/// What can be said of a tweet. Declared from best to worst: the verdict of a report is the `max`
/// of its findings, so one bad finding can never be compensated by good ones.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Verdict {
    /// Exists, written by an account the operator trusts, gives the exact address of the token (when
    /// there is one), no sign of imitation.
    Authentic,
    /// A check could not be done. Not a suspicion, never a green light either.
    Unverifiable,
    /// Exists, but something does not fit.
    Doubtful,
    /// X does not know this tweet, or no longer does.
    FakeOrDeleted,
}

/// One result of one check. `Display` gives the short sentence shown to the user.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Finding {
    /// X answered that the tweet does not exist. → `FakeOrDeleted`
    NotFound,
    /// It existed at a former check. → `FakeOrDeleted`
    DeletedSince,
    /// X could not be asked (network, limit, unreadable answer). → `Unverifiable`
    LookupFailed,
    /// Written by the account the token announces, which the operator does not trust: the creator
    /// chose it, it may be their own or a bot. → `Unverifiable`
    AuthorAnnouncedOnly { author: Handle },
    /// Written by an account of the operator's list.
    AuthorKnown { author: Handle },
    /// Written by someone else. → `Doubtful`
    AuthorDiffers { announced: Handle, author: Handle },
    /// Nobody answers for the author. X is full of bots that push a token by quoting it. → `Unverifiable`
    AuthorUnknown { author: Handle },
    /// The token may announce this author: its metadata could not be read. → `Unverifiable`
    AnnouncedUnread { author: Handle },
    /// The author's name imitates a known account. → `Doubtful`
    Imitates { author: Handle, known: Handle },
    /// Posted before the token was created: the token may simply reuse a famous tweet.
    PostedBeforeToken { secs: u64 },
    /// Posted after the token was created.
    PostedAfterToken { secs: u64 },
    /// The text gives the exact address of the token.
    MentionsToken,
    /// The text gives the ticker only, which any other token can share. → `Unverifiable`
    MentionsTickerOnly,
    /// The text says nothing of the token: a real, famous tweet can be attached to any token. → `Unverifiable`
    DoesNotMentionToken,
    /// The text gives an address made to be mistaken for the token's. → `Doubtful`
    LookAlikeAddress { address: String },
}

impl Finding {
    /// Whether the same check may succeed later: someone did not answer.
    pub fn is_temporary(&self) -> bool {
        matches!(
            self,
            Finding::LookupFailed | Finding::AnnouncedUnread { .. }
        )
    }

    /// The best verdict still possible with this finding.
    pub fn verdict(&self) -> Verdict {
        match self {
            Finding::NotFound | Finding::DeletedSince => Verdict::FakeOrDeleted,
            Finding::AuthorDiffers { .. }
            | Finding::Imitates { .. }
            | Finding::LookAlikeAddress { .. } => Verdict::Doubtful,
            Finding::LookupFailed
            | Finding::AuthorAnnouncedOnly { .. }
            | Finding::AuthorUnknown { .. }
            | Finding::AnnouncedUnread { .. }
            | Finding::MentionsTickerOnly
            | Finding::DoesNotMentionToken => Verdict::Unverifiable,
            Finding::AuthorKnown { .. }
            | Finding::PostedBeforeToken { .. }
            | Finding::PostedAfterToken { .. }
            | Finding::MentionsToken => Verdict::Authentic,
        }
    }
}

impl fmt::Display for Finding {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Finding::NotFound => write!(f, "tweet not found on X"),
            Finding::DeletedSince => write!(f, "tweet deleted since the last check"),
            Finding::LookupFailed => write!(f, "X could not be asked"),
            Finding::AuthorAnnouncedOnly { author } => {
                write!(
                    f,
                    "written by {author}, an account chosen by the creator of the token and not in the trusted accounts"
                )
            }
            Finding::AuthorKnown { author } => {
                write!(f, "written by {author}, a trusted account")
            }
            Finding::AuthorDiffers { announced, author } => {
                write!(f, "announced as {announced}, written by {author}")
            }
            Finding::AuthorUnknown { author } => {
                write!(f, "{author} is an unknown account, maybe a bot")
            }
            Finding::AnnouncedUnread { author } => {
                write!(
                    f,
                    "written by {author}, the account announced by the token could not be read"
                )
            }
            Finding::Imitates { author, known } => write!(f, "{author} imitates {known}"),
            Finding::PostedBeforeToken { secs } => {
                write!(f, "posted {} before the token", Elapsed(*secs))
            }
            Finding::PostedAfterToken { secs } => {
                write!(f, "posted {} after the token", Elapsed(*secs))
            }
            Finding::MentionsToken => write!(f, "gives the exact address of the token"),
            Finding::MentionsTickerOnly => {
                write!(
                    f,
                    "quotes the ticker without the address: another token can have the same one"
                )
            }
            Finding::DoesNotMentionToken => {
                write!(f, "does not mention the token: nothing links them")
            }
            Finding::LookAlikeAddress { address } => {
                write!(
                    f,
                    "quotes an address that looks alike but differs: {address}"
                )
            }
        }
    }
}

/// A duration in its largest whole unit.
struct Elapsed(u64);

impl fmt::Display for Elapsed {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self.0 {
            secs @ 0..60 => write!(f, "{secs} s"),
            secs @ 60..3_600 => write!(f, "{} min", secs / 60),
            secs @ 3_600..86_400 => write!(f, "{} h", secs / 3_600),
            secs => write!(f, "{} d", secs / 86_400),
        }
    }
}

/// The complete answer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TweetReport {
    /// The worst verdict among the findings.
    pub verdict: Verdict,
    /// Every check done, in a fixed order. Never empty.
    pub findings: Vec<Finding>,
}
