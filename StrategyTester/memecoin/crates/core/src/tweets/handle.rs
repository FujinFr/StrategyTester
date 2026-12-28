//! An X account name, and whether it imitates another one.

use std::fmt;

use unicode_security::confusable_detection::skeleton;

/// Longest account name X accepts.
const MAX_HANDLE_CHARS: usize = 15;

/// Known names shorter than this are compared by look only: one letter away from a 4-letter name
/// is usually just another name.
const MIN_CHARS_FOR_DISTANCE: usize = 5;

/// Typing mistakes (one letter added, removed, replaced or two swapped) that still read as the same name.
const MAX_DISTANCE: usize = 1;

/// An X account name without its `@`: 1 to 15 ASCII letters, digits or `_`. Compared ignoring case, as X does.
#[derive(Debug, Clone)]
pub struct Handle(String);

impl Handle {
    /// `None` when `name` cannot be an account name. One leading `@` is accepted.
    pub fn new(name: &str) -> Option<Self> {
        let name = name.strip_prefix('@').unwrap_or(name);
        let is_valid = (1..=MAX_HANDLE_CHARS).contains(&name.len())
            && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_');
        is_valid.then(|| Self(name.to_owned()))
    }

    /// The name as it was written.
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// The first of `known` that this account imitates; an account never imitates itself, so a
    /// handle of the list gives `None` even when the list holds a similar one.
    pub fn imitates<'a>(&self, known: &'a [Handle]) -> Option<&'a Handle> {
        if known.contains(self) {
            return None;
        }
        let (name, drawn) = (self.0.to_ascii_lowercase(), self.drawn());
        known.iter().find(|other| {
            let (known_name, known_drawn) = (other.0.to_ascii_lowercase(), other.drawn());
            drawn == known_drawn
                || known_name.len() >= MIN_CHARS_FOR_DISTANCE
                    && (is_one_slip_away(&name, &known_name)
                        || is_one_slip_away(&drawn, &known_drawn))
        })
    }

    /// What the eye reads: `I`, `l` and `1` are one shape, so are `0` and `O`, `rn` and `m`
    /// (UTS 39). The case is dropped after: `I` and `i` do not look alike.
    fn drawn(&self) -> String {
        skeleton(&self.0).collect::<String>().to_lowercase()
    }
}

impl PartialEq for Handle {
    fn eq(&self, other: &Self) -> bool {
        self.0.eq_ignore_ascii_case(&other.0)
    }
}

impl Eq for Handle {}

impl fmt::Display for Handle {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "@{}", self.0)
    }
}

fn is_one_slip_away(name: &str, known: &str) -> bool {
    strsim::damerau_levenshtein(name, known) <= MAX_DISTANCE
}
