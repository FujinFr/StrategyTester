//! The Telegram client against a local HTTP server.

#[path = "common/http.rs"]
mod local;

use std::time::Duration;

use local::{http, server};
use memecoin_worker::config::Secret;
use memecoin_worker::integrations::telegram::{MessageFailure, Messenger, Telegram};

fn client(url: &str) -> Telegram {
    Telegram::new(url, Secret::new("1:KEY"), "42").unwrap()
}

#[tokio::test]
async fn a_message_is_posted_to_the_address_of_the_bot() {
    let (url, requests) = server(vec![http("200 OK", r#"{"ok":true,"result":{}}"#)]).await;
    client(&url).send("hello").await.unwrap();
    assert_eq!(
        *requests.lock().unwrap(),
        ["POST /oembed/bot1:KEY/sendMessage HTTP/1.1"]
    );
}

#[tokio::test]
async fn a_failure_says_what_to_do_and_never_shows_the_token() {
    let slow = r#"{"ok":false,"error_code":429,"description":"Too Many Requests: retry after 7","parameters":{"retry_after":7}}"#;
    let unknown = r#"{"ok":false,"error_code":400,"description":"Bad Request: chat not found"}"#;
    let (url, _) = server(vec![
        http("429 Too Many Requests", slow),
        http("429 Too Many Requests", "not json"),
        http("400 Bad Request", unknown),
        http("502 Bad Gateway", "<html>"),
    ])
    .await;
    let telegram = client(&url);
    let mut failures: Vec<MessageFailure> = Vec::new();
    for _ in 0..5 {
        failures.push(telegram.send("hello").await.unwrap_err()); // the last one: nobody listens
    }
    assert!(
        matches!(&failures[0], MessageFailure::TooMany(wait) if *wait == Duration::from_secs(7))
    );
    assert!(
        matches!(&failures[1], MessageFailure::TooMany(wait) if *wait == Duration::from_secs(30))
    );
    assert!(failures[2].to_string().contains("chat not found"));
    assert!(matches!(&failures[4], MessageFailure::Http(_)));
    let refused: Vec<bool> = failures.iter().map(MessageFailure::is_refusal).collect();
    assert_eq!(refused, [false, false, true, false, false]);
    for failure in &failures {
        let shown = format!("{failure} {failure:?} {telegram:?}");
        assert!(!shown.contains("KEY"), "{shown}");
    }
}
