//! The verdict and every finding behind it.

use std::fmt;

use super::handle::Handle;

/// What can be said of a tweet. Declared from best to worst: the verdict of a report is the `max`
/// of its findings, so one bad finding can never be compensated by good ones.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Verdict {
    /// Exists, written by the announced account, about the token (when there is one), no sign of imitation.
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
    /// Written by the announced account.
    AuthorMatches { author: Handle },
    /// Written by someone else. → `Doubtful`
    AuthorDiffers { announced: Handle, author: Handle },
    /// No account was announced: nothing to compare the author with. → `Unverifiable`
    AuthorNotAnnounced { author: Handle },
    /// The author's name imitates a known account. → `Doubtful`
    Imitates { author: Handle, known: Handle },
    /// Posted before the token was created: the token may simply reuse a famous tweet.
    PostedBeforeToken { secs: u64 },
    /// Posted after the token was created.
    PostedAfterToken { secs: u64 },
    /// The text gives the address or the ticker of the token.
    MentionsToken,
    /// The text says nothing of the token: a real, famous tweet can be attached to any token. → `Unverifiable`
    DoesNotMentionToken,
    /// The text gives an address made to be mistaken for the token's. → `Doubtful`
    LookAlikeAddress { address: String },
}

impl Finding {
    /// The best verdict still possible with this finding.
    pub fn verdict(&self) -> Verdict {
        match self {
            Finding::NotFound | Finding::DeletedSince => Verdict::FakeOrDeleted,
            Finding::AuthorDiffers { .. }
            | Finding::Imitates { .. }
            | Finding::LookAlikeAddress { .. } => Verdict::Doubtful,
            Finding::LookupFailed
            | Finding::AuthorNotAnnounced { .. }
            | Finding::DoesNotMentionToken => Verdict::Unverifiable,
            Finding::AuthorMatches { .. }
            | Finding::PostedBeforeToken { .. }
            | Finding::PostedAfterToken { .. }
            | Finding::MentionsToken => Verdict::Authentic,
        }
    }
}

impl fmt::Display for Finding {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Finding::NotFound => write!(f, "tweet introuvable sur X"),
            Finding::DeletedSince => write!(f, "tweet supprimé depuis la dernière vérification"),
            Finding::LookupFailed => write!(f, "X n'a pas pu être interrogé"),
            Finding::AuthorMatches { author } => write!(f, "écrit par le compte annoncé, {author}"),
            Finding::AuthorDiffers { announced, author } => {
                write!(f, "annoncé de {announced}, écrit par {author}")
            }
            Finding::AuthorNotAnnounced { author } => {
                write!(f, "écrit par {author}, aucun compte annoncé à comparer")
            }
            Finding::Imitates { author, known } => write!(f, "{author} imite {known}"),
            Finding::PostedBeforeToken { secs } => {
                write!(f, "publié {} avant le token", Elapsed(*secs))
            }
            Finding::PostedAfterToken { secs } => {
                write!(f, "publié {} après le token", Elapsed(*secs))
            }
            Finding::MentionsToken => write!(f, "cite le token"),
            Finding::DoesNotMentionToken => write!(f, "ne cite pas le token : rien ne les relie"),
            Finding::LookAlikeAddress { address } => {
                write!(
                    f,
                    "cite une adresse ressemblante mais différente : {address}"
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
            secs => write!(f, "{} j", secs / 86_400),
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
