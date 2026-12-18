//! Excerpts of untrusted text, safe to put in an error message or a log line.

/// Longest excerpt kept, in characters.
pub(crate) const SNIPPET_CHARS: usize = 120;

/// First characters of untrusted text, for an error message. Control characters are dropped: the
/// text comes from a remote server and a newline would forge a log line.
pub(crate) fn snippet(text: &str) -> String {
    text.chars()
        .filter(|c| !c.is_control())
        .take(SNIPPET_CHARS)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn control_characters_are_dropped_and_the_length_is_bounded() {
        assert_eq!(snippet("a\nb\r\nc\u{0}d"), "abcd");
        assert_eq!(snippet(&"é".repeat(500)).chars().count(), SNIPPET_CHARS);
    }
}
