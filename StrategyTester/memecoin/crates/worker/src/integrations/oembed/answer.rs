//! What the oEmbed endpoint answers for a tweet that exists (pure).

use html_escape::decode_html_entities;
use memecoin_core::{Handle, parse_profile_url};
use serde::Deserialize;

/// The fields used. The text is only inside `html`:
/// `<blockquote …><p lang="en" dir="ltr">text</p>&mdash; Name (@handle) <a …>date</a></blockquote>`.
#[derive(Debug, Deserialize)]
struct Answer {
    author_url: String,
    html: String,
}

/// The author and the plain text of a tweet; `None` when the answer does not have the known shape.
pub fn parse_answer(body: &str) -> Option<(Handle, String)> {
    let answer: Answer = serde_json::from_str(body).ok()?;
    let author: Handle = parse_profile_url(&answer.author_url)?;
    Some((author, plain_text(first_paragraph(&answer.html)?)))
}

/// X escapes the text of the tweet: a `</p>` written by its author arrives as `&lt;/p&gt;`.
fn first_paragraph(html: &str) -> Option<&str> {
    let (_, from_tag) = html.split_once("<p")?;
    let (_, content) = from_tag.split_once('>')?;
    let (text, _) = content.split_once("</p>")?;
    Some(text)
}

/// Every tag becomes a space, so that `<br>` or a link never glues two words together, then the
/// entities are decoded (in that order: a decoded `<` is text, not a tag).
fn plain_text(html: &str) -> String {
    let mut text = String::with_capacity(html.len());
    let mut in_tag = false;
    for c in html.chars() {
        match c {
            '<' => {
                in_tag = true;
                text.push(' ');
            }
            '>' if in_tag => in_tag = false,
            _ if in_tag => {}
            _ => text.push(c),
        }
    }
    decode_html_entities(&text).trim().to_owned()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Real answer of 2026-12-23 for https://x.com/i/status/20.
    const JACK: &str = r#"{"url":"https:\/\/x.com\/jack\/status\/20","author_name":"jack","author_url":"https:\/\/x.com\/jack","html":"\u003Cblockquote class=\"twitter-tweet\" data-dnt=\"true\"\u003E\u003Cp lang=\"en\" dir=\"ltr\"\u003Ejust setting up my twttr\u003C\/p\u003E&mdash; jack (@jack) \u003Ca href=\"https:\/\/x.com\/jack\/status\/20?ref_src=twsrc%5Etfw\"\u003EMarch 21, 2006\u003C\/a\u003E\u003C\/blockquote\u003E\n\n","width":550,"height":null,"type":"rich","cache_age":"3153600000","provider_name":"X","provider_url":"https:\/\/x.com","version":"1.0"}"#;

    fn answer(author_url: &str, paragraph: &str) -> String {
        let html = format!("<blockquote>{paragraph}&mdash; x (@x)</blockquote>");
        serde_json::json!({ "author_url": author_url, "html": html }).to_string()
    }

    #[test]
    fn reads_a_real_answer() {
        let (author, text) = parse_answer(JACK).unwrap();
        assert_eq!(author.as_str(), "jack");
        assert_eq!(text, "just setting up my twttr");
    }

    #[test]
    fn turns_the_html_into_the_text_the_reader_sees() {
        let paragraph = r#"<p lang="en">A &amp; B<br>$PEPE<a href="https://t.co/x">link</a> &lt;/p&gt;&#39;</p>"#;
        let (_, text) = parse_answer(&answer("https://twitter.com/pepe", paragraph)).unwrap();
        assert_eq!(text, "A & B $PEPE link  </p>'");
    }

    #[test]
    fn refuses_another_shape_instead_of_guessing() {
        for body in [
            "",
            "<html>",
            "{}",
            "[]",
            r#"{"author_url":"https://x.com/jack"}"#,
        ] {
            assert_eq!(parse_answer(body), None, "{body}");
        }
        assert_eq!(
            parse_answer(&answer("https://evil.io/jack", "<p>a</p>")),
            None
        );
        assert_eq!(
            parse_answer(&answer("https://x.com/jack", "no paragraph")),
            None
        );
    }
}
