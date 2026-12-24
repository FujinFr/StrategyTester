//! The address of a metadata file, and what it says (pure).

use memecoin_core::{Announced, Handle, TweetRef, parse_profile_url, parse_tweet_url};
use serde_json::{Map, Value};

/// `Qm…` has 46 characters, `bafkrei…` 59; longer hashes exist, never that long.
const CID_CHARS: std::ops::RangeInclusive<usize> = 46..=128;

/// The IPFS identifier inside `https://<any gateway>/ipfs/<CID>` or `ipfs://<CID>`. Letters and
/// digits only: it is later added to the address of our gateway.
pub fn ipfs_cid(uri: &str) -> Option<&str> {
    let (_, path) = uri
        .split_once("/ipfs/")
        .or_else(|| uri.split_once("ipfs://"))?;
    let cid: &str = path.split(['/', '?', '#']).next()?;
    let is_cid = CID_CHARS.contains(&cid.len()) && cid.bytes().all(|b| b.is_ascii_alphanumeric());
    is_cid.then_some(cid)
}

/// The X account named by a metadata JSON; `None` when the body is not one (an error page, an error
/// in JSON): the metadata of a token names it. A link to a tweet names nobody: anyone can paste the
/// tweet of a famous account.
pub fn parse_metadata(body: &str) -> Option<Announced> {
    let account: Option<Handle> = twitter_link(body)?.as_deref().and_then(parse_profile_url);
    Some(account.map_or(Announced::Nobody, Announced::Account))
}

/// The tweet a metadata JSON links to, to be verified; the outer `None` when the body is not one.
pub fn parse_linked_tweet(body: &str) -> Option<Option<TweetRef>> {
    let tweet: Option<TweetRef> = twitter_link(body)?
        .as_deref()
        .and_then(|link| parse_tweet_url(link).ok());
    Some(tweet)
}

fn twitter_link(body: &str) -> Option<Option<String>> {
    let metadata: Map<String, Value> = serde_json::from_str(body).ok()?;
    if !metadata.contains_key("name") && !metadata.contains_key("symbol") {
        return None;
    }
    let link: Option<&str> = metadata.get("twitter").and_then(Value::as_str);
    Some(link.map(str::to_owned))
}

#[cfg(test)]
mod tests {
    use super::*;

    const CID: &str = "bafkreifix2dqxghx2y3kenfoulriyh4bmjzpnczfus4ahtevgtdbpghzwy";

    #[test]
    fn finds_the_identifier_whatever_the_gateway() {
        for uri in [
            format!("https://ipfs.io/ipfs/{CID}"),
            format!("https://pump.mypinata.cloud/ipfs/{CID}?x=1"),
            format!("https://evil.io/ipfs/{CID}/file.json"),
            format!("ipfs://{CID}"),
        ] {
            assert_eq!(ipfs_cid(&uri), Some(CID), "{uri}");
        }
    }

    #[test]
    fn an_address_without_a_clean_identifier_gives_nothing() {
        for uri in [
            "",
            "https://evil.io/metadata.json",
            "https://ipfs.io/ipfs/",
            "https://ipfs.io/ipfs/short",
            "https://ipfs.io/ipfs/..%2f..%2fadmin%2faaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
            &format!("https://ipfs.io/ipfs/{}", "a".repeat(129)),
            &format!("https://ipfs.io/ipfs/{}", "é".repeat(30)),
        ] {
            assert_eq!(ipfs_cid(uri), None, "{uri}");
        }
    }

    // Bodies of the live tokens of 2026-12-23.
    #[test]
    fn reads_the_profile_link_and_nothing_else() {
        let account = Announced::Account(Handle::new("Lamiscope").unwrap());
        for (body, expected) in [
            (
                r#"{"name":"n","twitter":"https://x.com/Lamiscope","website":"w"}"#,
                account,
            ),
            (
                r#"{"name":"n","twitter":"https://x.com/toly/status/2135861776646541366"}"#,
                Announced::Nobody,
            ),
            (
                r#"{"name":"n","twitter":"https://evil.io/toly"}"#,
                Announced::Nobody,
            ),
            (r#"{"name":"n","twitter":5}"#, Announced::Nobody),
            (r#"{"symbol":"s","showName":true}"#, Announced::Nobody),
        ] {
            assert_eq!(parse_metadata(body), Some(expected), "{body}");
        }
    }

    #[test]
    fn reads_the_tweet_link_and_nothing_else() {
        let tweet =
            |link: &str| parse_linked_tweet(&format!(r#"{{"name":"n","twitter":"{link}"}}"#));
        let found = tweet("https://x.com/toly/status/2135861776646541366?s=20").unwrap();
        let expected = TweetRef {
            id: 2_135_861_776_646_541_366,
            handle: Handle::new("toly"),
        };
        assert_eq!(found, Some(expected));
        for link in [
            "",
            "https://x.com/toly",
            "https://evil.io/toly/status/2135861776646541366",
        ] {
            assert_eq!(tweet(link), Some(None), "{link}");
        }
        assert_eq!(parse_linked_tweet(r#"{"name":"n"}"#), Some(None));
        assert_eq!(parse_linked_tweet("<html>maintenance</html>"), None);
    }

    #[test]
    fn a_body_that_is_not_metadata_is_no_answer() {
        for body in [
            "",
            "<html>maintenance</html>",
            "[1]",
            "null",
            r#"{"error":"quota"}"#,
        ] {
            assert_eq!(parse_metadata(body), None, "{body}");
        }
    }
}
