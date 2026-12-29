use super::*;

const MINT: &str = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJospump";
/// Created 2026-12-01T10:00:00Z.
const TOKEN_CREATED_MS: u64 = 1_796_119_200_000;

fn handle(name: &str) -> Handle {
    Handle::new(name).unwrap()
}

fn tweet_posted_at(ms: u64, account: Option<&str>) -> TweetRef {
    TweetRef {
        id: (ms - 1_288_834_974_657) << 22,
        handle: account.map(handle),
    }
}

fn found(author: &str, text: &str) -> Lookup {
    Lookup::Found {
        author: handle(author),
        text: text.to_owned(),
    }
}

fn token() -> TokenClaim<'static> {
    TokenClaim {
        mint: MINT,
        ticker: "PEPE",
        created_at_ms: Some(TOKEN_CREATED_MS),
    }
}

fn claim<'a>(tweet: &'a TweetRef, known_accounts: &'a [Handle]) -> TweetClaim<'a> {
    TweetClaim {
        tweet,
        announced: &Announced::Nobody,
        known_accounts,
        token: Some(token()),
        was_found_before: false,
    }
}

// --- links ---

#[test]
fn reads_every_form_of_tweet_link() {
    for (url, account) in [
        ("https://x.com/jack/status/20", Some("jack")),
        ("http://twitter.com/jack/status/20?s=20&t=abc", Some("jack")),
        (
            "https://mobile.twitter.com/jack/statuses/20#x",
            Some("jack"),
        ),
        ("https://WWW.X.COM/jack/status/20/photo/1", Some("jack")),
        ("  https://x.com//jack/status/20/  ", Some("jack")),
        ("https://x.com/i/status/20", None),
        ("https://x.com/i/web/status/20", None),
        ("https://x.com/I/web/statuses/20", None),
        ("https://x.com/i/statuses/20", None),
        ("https://x.com/a-name-that-cannot-exist/status/20", None),
    ] {
        let tweet = parse_tweet_url(url).unwrap_or_else(|error| panic!("{url}: {error}"));
        assert_eq!(tweet.id, 20, "{url}");
        assert_eq!(tweet.handle, account.map(handle), "{url}");
        assert_eq!(tweet.canonical_url(), "https://x.com/i/status/20");
    }
}

#[test]
fn refuses_another_site_made_to_look_like_x() {
    for url in [
        "https://x.com.evil.io/jack/status/20",
        "https://x.com@evil.io/jack/status/20",
        "https://evil.io/x.com/jack/status/20",
        "https://x.com:8080/jack/status/20",
        "https://х.com/jack/status/20", // Cyrillic х
        "https://x.com\\evil.io/jack/status/20",
        "ftp://x.com/jack/status/20",
        "javascript://x.com/jack/status/20",
        "x.com/jack/status/20",
        "",
    ] {
        assert_eq!(parse_tweet_url(url), Err(TweetUrlError::NotX), "{url}");
        assert_eq!(parse_profile_url(url), None, "{url}");
    }
}

#[test]
fn refuses_a_link_to_x_that_is_not_a_tweet_or_has_no_valid_id() {
    for url in [
        "https://x.com",
        "https://x.com/jack",
        "https://x.com/i/communities/20",
        "https://x.com/jack/status",
    ] {
        assert_eq!(parse_tweet_url(url), Err(TweetUrlError::NotATweet), "{url}");
    }
    for id in ["0", "-1", "+20", "20a", "9223372036854775808", "%32%30"] {
        let url = format!("https://x.com/jack/status/{id}");
        assert_eq!(
            parse_tweet_url(&url),
            Err(TweetUrlError::InvalidId),
            "{url}"
        );
    }
}

#[test]
fn reads_the_account_of_a_profile_but_not_a_page_of_x() {
    assert_eq!(
        parse_profile_url("https://x.com/Jack?lang=fr"),
        Some(handle("jack"))
    );
    for url in [
        "https://x.com/i/communities/1",
        "https://x.com/search?q=pepe",
        "https://x.com/Home",
        "https://x.com/login",
        "https://x.com/jack/status/20",
        "https://x.com/",
    ] {
        assert_eq!(parse_profile_url(url), None, "{url}");
    }
}

#[test]
fn dates_a_tweet_from_its_id() {
    // https://en.wikipedia.org/wiki/Snowflake_ID: tweet 1541815603606036480 was posted on 2022-06-28T16:07:40.105Z
    let tweet = TweetRef {
        id: 1_541_815_603_606_036_480,
        handle: None,
    };
    assert_eq!(tweet.posted_at_ms(), Some(1_656_432_460_105));
    // the first tweets were numbered one by one: no date inside
    assert_eq!(
        TweetRef {
            id: 20,
            handle: None
        }
        .posted_at_ms(),
        None
    );
}

// --- accounts ---

#[test]
fn a_handle_is_1_to_15_ascii_letters_digits_or_underscore() {
    assert!(Handle::new("@jack").is_some());
    for bad in [
        "",
        "@",
        "@@jack",
        "sixteen_letters_",
        "jàck",
        "ja ck",
        "ja-ck",
    ] {
        assert!(Handle::new(bad).is_none(), "{bad}");
    }
}

#[test]
fn spots_an_imitation() {
    let known = [handle("elonmusk"), handle("pmarca")];
    for fake in [
        "eIonmusk",
        "e1onmusk",
        "elonrnusk",
        "elonmusk_",
        "elonmsuk",
        "elonmuskk",
        "pmarc4",
        "PMARCAA",
        "3lonrnusk",
        "e1onmusk_",
    ] {
        assert!(handle(fake).imitates(&known).is_some(), "{fake}");
    }
    for honest in ["elonmusk", "ElonMusk", "jack", "elonmusk2024"] {
        assert_eq!(handle(honest).imitates(&known), None, "{honest}");
    }
}

#[test]
fn a_short_known_name_is_compared_by_look_only() {
    let known = [handle("jack")];
    assert_eq!(handle("jackk").imitates(&known), None);
    assert_eq!(
        handle("cobie").imitates(&[handle("c0bie")]),
        Some(&handle("c0bie"))
    );
}

#[test]
fn a_known_account_close_to_another_known_one_is_not_an_imitation() {
    let known = [handle("solana"), handle("solanaa")];
    assert_eq!(handle("solanaa").imitates(&known), None);
}

// --- mentions ---

#[test]
fn finds_the_address_or_the_ticker() {
    for text in [
        format!("CA: {MINT}"),
        format!("https://pump.fun/coin/{MINT}?x=1"),
        format!("$PEPE {MINT}"),
    ] {
        let found = find_mention(&text, MINT, "PEPE");
        assert_eq!(found, TokenMention::Address, "{text}");
    }
    for text in ["buy $pepe now", "$PEPE.", "PEPE is live", "(PEPE)"] {
        let found = find_mention(text, MINT, "PEPE");
        assert_eq!(found, TokenMention::TickerOnly, "{text}");
    }
    for text in ["", "a pepe frog", "PEPE2", "$PEPE2", "XPEPE", "$$"] {
        assert_eq!(
            find_mention(text, MINT, "PEPE"),
            TokenMention::Absent,
            "{text}"
        );
    }
}

#[test]
fn a_ticker_can_be_empty_written_with_a_dollar_or_not_ascii() {
    assert_eq!(find_mention("$ $$", MINT, ""), TokenMention::Absent);
    assert_eq!(find_mention("$ $$", MINT, "$"), TokenMention::Absent);
    assert_eq!(
        find_mention("go $pepe", MINT, "$PEPE"),
        TokenMention::TickerOnly
    );
    assert_eq!(
        find_mention("é猫é 猫", MINT, "猫"),
        TokenMention::TickerOnly
    );
}

#[test]
fn a_look_alike_address_is_an_alert_even_next_to_the_real_one() {
    let same_start = "7xKXmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmpump";
    let same_end = "9aaammmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmuJospump";
    for fake in [same_start, same_end] {
        let expected = TokenMention::LookAlike {
            address: fake.to_owned(),
        };
        assert_eq!(find_mention(fake, MINT, "PEPE"), expected);
        assert_eq!(
            find_mention(&format!("{MINT} {fake} $PEPE"), MINT, "PEPE"),
            expected
        );
    }
}

#[test]
fn another_pump_fun_address_is_not_a_look_alike_because_of_its_common_ending() {
    let other = "9aaammmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmpump";
    assert_eq!(find_mention(other, MINT, "PEPE"), TokenMention::Absent);
}

// --- verdict ---

#[test]
fn a_real_tweet_that_ignores_the_token_is_not_a_green_light() {
    let three_years: u64 = 3 * 365 * 86_400_000;
    let tweet = tweet_posted_at(TOKEN_CREATED_MS - three_years, Some("elonmusk"));
    let report = verify(
        &found("elonmusk", "gm"),
        &claim(&tweet, &[handle("elonmusk")]),
    );
    assert_eq!(report.verdict, Verdict::Unverifiable);
    assert!(report.findings.contains(&Finding::DoesNotMentionToken));
}

#[test]
fn the_account_a_token_announces_is_not_enough() {
    // the creator can announce their own account, or a bot
    let known = [handle("elonmusk")];
    let announced = Announced::Account(handle("pepe"));
    for link_name in [Some("pepe"), Some("other"), None] {
        let tweet = tweet_posted_at(TOKEN_CREATED_MS + 7_200_000, link_name);
        let by_the_token = TweetClaim {
            announced: &announced,
            ..claim(&tweet, &known)
        };
        let report = verify(&found("Pepe", MINT), &by_the_token);
        assert_eq!(report.verdict, Verdict::Unverifiable, "{link_name:?}");
        assert_eq!(
            report.findings,
            [
                Finding::AuthorAnnouncedOnly {
                    author: handle("pepe")
                },
                Finding::PostedAfterToken { secs: 7_200 },
                Finding::MentionsToken,
            ]
        );
        assert!(!report.findings[0].is_temporary());
    }
}

#[test]
fn authentic_needs_a_trusted_account_and_the_address_of_the_token() {
    let known = [handle("elonmusk")];
    let tweet = tweet_posted_at(TOKEN_CREATED_MS, Some("elonmusk"));
    let trusted = claim(&tweet, &known);
    let report = verify(&found("elonmusk", MINT), &trusted);
    assert_eq!(report.verdict, Verdict::Authentic);
    // a famous account that once wrote the ticker proves nothing
    let report = verify(&found("elonmusk", "$PEPE"), &trusted);
    assert_eq!(report.verdict, Verdict::Unverifiable);
    assert!(report.findings.contains(&Finding::MentionsTickerOnly));
}

#[test]
fn a_trusted_account_announced_by_the_token_stays_trusted() {
    let known = [handle("elonmusk")];
    let announced = Announced::Account(handle("elonmusk"));
    // the token names the real author: a wrong name in the link accuses nobody
    for link_name in [Some("elonmusk"), Some("pepe"), None] {
        let tweet = tweet_posted_at(TOKEN_CREATED_MS, link_name);
        let report = verify(
            &found("elonmusk", MINT),
            &TweetClaim {
                announced: &announced,
                ..claim(&tweet, &known)
            },
        );
        assert_eq!(report.verdict, Verdict::Authentic, "{link_name:?}");
        assert_eq!(
            report.findings[0],
            Finding::AuthorKnown {
                author: handle("elonmusk")
            }
        );
    }
}

#[test]
fn a_bot_that_quotes_the_token_proves_nothing() {
    for link_name in [Some("bot4821"), None] {
        let tweet = tweet_posted_at(TOKEN_CREATED_MS, link_name);
        let report = verify(
            &found("bot4821", &format!("$PEPE {MINT}")),
            &claim(&tweet, &[handle("elonmusk")]),
        );
        assert_eq!(report.verdict, Verdict::Unverifiable);
        assert_eq!(
            report.findings[0],
            Finding::AuthorUnknown {
                author: handle("bot4821")
            }
        );
    }
}

#[test]
fn a_trusted_account_answers_for_itself_unless_the_link_lies() {
    let known = [handle("elonmusk")];
    let announced = Announced::Account(handle("pepe"));
    let tweet = tweet_posted_at(TOKEN_CREATED_MS, None);
    let elsewhere = TweetClaim {
        announced: &announced,
        ..claim(&tweet, &known)
    };
    for claim in [claim(&tweet, &known), elsewhere] {
        let report = verify(&found("elonmusk", MINT), &claim);
        assert_eq!(report.verdict, Verdict::Authentic);
        assert_eq!(
            report.findings[0],
            Finding::AuthorKnown {
                author: handle("elonmusk")
            }
        );
    }
    let lying = tweet_posted_at(TOKEN_CREATED_MS, Some("pepe"));
    let report = verify(&found("elonmusk", MINT), &claim(&lying, &known));
    assert_eq!(report.verdict, Verdict::Doubtful);
}

#[test]
fn a_failure_of_x_is_never_authentic_nor_fake() {
    let tweet = tweet_posted_at(TOKEN_CREATED_MS, Some("pepe"));
    for was_found_before in [false, true] {
        let claim = TweetClaim {
            was_found_before,
            ..claim(&tweet, &[])
        };
        let report = verify(&Lookup::Unavailable, &claim);
        assert_eq!(report.verdict, Verdict::Unverifiable);
        assert_eq!(report.findings, [Finding::LookupFailed]);
    }
}

#[test]
fn a_missing_tweet_was_deleted_only_if_it_was_seen_before() {
    let tweet = tweet_posted_at(TOKEN_CREATED_MS, None);
    let first = verify(&Lookup::NotFound, &claim(&tweet, &[]));
    assert_eq!(
        (first.verdict, first.findings),
        (Verdict::FakeOrDeleted, vec![Finding::NotFound])
    );
    let again = verify(
        &Lookup::NotFound,
        &TweetClaim {
            was_found_before: true,
            ..claim(&tweet, &[])
        },
    );
    assert_eq!(
        (again.verdict, again.findings),
        (Verdict::FakeOrDeleted, vec![Finding::DeletedSince])
    );
}

#[test]
fn a_link_with_a_wrong_account_name_is_doubtful() {
    // X serves the tweet whatever the account written in the link
    let tweet = tweet_posted_at(TOKEN_CREATED_MS, Some("elonmusk"));
    let report = verify(&found("nobody", "$PEPE"), &claim(&tweet, &[]));
    assert_eq!(report.verdict, Verdict::Doubtful);
    assert!(report.findings.contains(&Finding::AuthorDiffers {
        announced: handle("elonmusk"),
        author: handle("nobody")
    }));
}

#[test]
fn the_account_of_the_token_wins_over_the_one_of_the_link() {
    let tweet = tweet_posted_at(TOKEN_CREATED_MS, Some("nobody"));
    let announced = Announced::Account(handle("pepe"));
    let report = verify(
        &found("nobody", ""),
        &TweetClaim {
            announced: &announced,
            ..claim(&tweet, &[])
        },
    );
    assert_eq!(report.verdict, Verdict::Doubtful);
}

#[test]
fn from_an_unknown_account_the_tweet_is_unverifiable_and_an_alert_still_wins() {
    let tweet = tweet_posted_at(TOKEN_CREATED_MS, None);
    let known = [handle("elonmusk")];
    assert_eq!(
        verify(&found("pepe", ""), &claim(&tweet, &known)).verdict,
        Verdict::Unverifiable
    );
    assert_eq!(
        verify(&found("eIonmusk", ""), &claim(&tweet, &known)).verdict,
        Verdict::Doubtful
    );
}

#[test]
fn an_imitator_who_signs_with_their_own_name_is_doubtful() {
    let tweet = tweet_posted_at(TOKEN_CREATED_MS, Some("eIonmusk"));
    let report = verify(
        &found("eIonmusk", "$PEPE"),
        &claim(&tweet, &[handle("elonmusk")]),
    );
    assert_eq!(report.verdict, Verdict::Doubtful);
}

#[test]
fn unread_metadata_is_not_taken_for_a_token_that_announces_nobody() {
    let tweet = tweet_posted_at(TOKEN_CREATED_MS, Some("pepe"));
    let unread = TweetClaim {
        announced: &Announced::Unavailable,
        ..claim(&tweet, &[])
    };
    let report = verify(&found("pepe", MINT), &unread);
    assert_eq!(report.verdict, Verdict::Unverifiable);
    assert!(report.findings[0].is_temporary());
    let report = verify(&found("nobody", MINT), &unread);
    assert_eq!(report.verdict, Verdict::Doubtful, "the link lies");
}

#[test]
fn a_look_alike_address_is_doubtful() {
    let tweet = tweet_posted_at(TOKEN_CREATED_MS, Some("pepe"));
    let report = verify(
        &found("pepe", "7xKXmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmpump"),
        &claim(&tweet, &[]),
    );
    assert_eq!(report.verdict, Verdict::Doubtful);
}

#[test]
fn a_tweet_checked_alone_says_nothing_of_a_token() {
    let tweet = tweet_posted_at(TOKEN_CREATED_MS, Some("pepe"));
    let report = verify(
        &found("pepe", ""),
        &TweetClaim {
            token: None,
            ..claim(&tweet, &[])
        },
    );
    assert_eq!(
        report.findings,
        [Finding::AuthorUnknown {
            author: handle("pepe")
        }]
    );
    assert_eq!(report.verdict, Verdict::Unverifiable);
}

#[test]
fn a_token_not_stored_yet_is_still_looked_for_by_its_address() {
    let tweet = tweet_posted_at(TOKEN_CREATED_MS, Some("pepe"));
    let unknown = TokenClaim {
        mint: MINT,
        ticker: "",
        created_at_ms: None,
    };
    let report = verify(
        &found("pepe", MINT),
        &TweetClaim {
            token: Some(unknown),
            ..claim(&tweet, &[])
        },
    );
    assert_eq!(
        report.findings,
        [
            Finding::AuthorUnknown {
                author: handle("pepe")
            },
            Finding::MentionsToken
        ]
    );
}

#[test]
fn a_finding_reads_as_a_short_sentence() {
    for (finding, sentence) in [
        (
            Finding::PostedAfterToken { secs: 59 },
            "posted 59 s after the token",
        ),
        (
            Finding::PostedAfterToken { secs: 3_599 },
            "posted 59 min after the token",
        ),
        (
            Finding::PostedBeforeToken { secs: 86_399 },
            "posted 23 h before the token",
        ),
        (
            Finding::PostedBeforeToken { secs: 86_400 },
            "posted 1 d before the token",
        ),
        (
            Finding::Imitates {
                author: handle("eIon"),
                known: handle("elon"),
            },
            "@eIon imitates @elon",
        ),
        (
            Finding::AuthorAnnouncedOnly {
                author: handle("pepe"),
            },
            "written by @pepe, an account chosen by the creator of the token and not in the trusted accounts",
        ),
    ] {
        assert_eq!(finding.to_string(), sentence);
    }
}

proptest::proptest! {
    #[test]
    fn hostile_text_never_panics(text in ".{0,200}", mint in ".{0,50}", ticker in ".{0,10}") {
        let _ = (parse_tweet_url(&text), parse_profile_url(&text), Handle::new(&text));
        let _ = find_mention(&text, &mint, &ticker);
        let _ = find_mention(&format!("{text}{mint}{ticker}{text}"), &mint, &ticker);
    }
}
