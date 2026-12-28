//! The oEmbed client against a local HTTP server: every answer X may give, and none.

use std::sync::{Arc, Mutex};

use memecoin_core::{Lookup, TweetRef};
use memecoin_worker::integrations::oembed::{OembedClient, TweetLookup};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

const TWEET: TweetRef = TweetRef {
    id: 1_541_815_603_606_036_480,
    handle: None,
};
const JACK: &str = r#"{"author_url":"https:\/\/x.com\/jack","html":"<blockquote><p lang=\"en\">hello<\/p><\/blockquote>"}"#;

/// Serves the given answers (status line, headers and body), one per connection, then refuses.
/// Returns its address and the request lines it received.
async fn server(answers: Vec<String>) -> (String, Arc<Mutex<Vec<String>>>) {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}/oembed", listener.local_addr().unwrap());
    let requests = Arc::new(Mutex::new(Vec::new()));
    let seen = requests.clone();
    tokio::spawn(async move {
        for answer in answers {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buffer = vec![0_u8; 8_192];
            let read = socket.read(&mut buffer).await.unwrap();
            let request = String::from_utf8_lossy(&buffer[..read]).into_owned();
            seen.lock()
                .unwrap()
                .push(request.lines().next().unwrap_or_default().to_owned());
            // the client may hang up on a body that is too long
            let _ = socket.write_all(answer.as_bytes()).await;
        }
    });
    (url, requests)
}

fn http(status: &str, body: &str) -> String {
    let length = body.len();
    format!("HTTP/1.1 {status}\r\nContent-Length: {length}\r\nConnection: close\r\n\r\n{body}")
}

async fn lookup(answers: Vec<String>) -> (Lookup, Vec<String>) {
    let (url, requests) = server(answers).await;
    let found = OembedClient::new(url).unwrap().lookup(&TWEET).await;
    let requests = requests.lock().unwrap().clone();
    (found, requests)
}

#[tokio::test]
async fn a_tweet_that_exists() {
    let (found, requests) = lookup(vec![http("200 OK", JACK)]).await;
    let Lookup::Found { author, text } = found else {
        panic!("{found:?}")
    };
    assert_eq!((author.as_str(), text.as_str()), ("jack", "hello"));
    assert_eq!(
        requests,
        [
            "GET /oembed?url=https%3A%2F%2Fx.com%2Fi%2Fstatus%2F1541815603606036480&omit_script=1&dnt=true HTTP/1.1"
        ]
    );
}

#[tokio::test]
async fn a_404_counts_only_while_x_still_serves_a_known_tweet() {
    let not_found = || http("404 Not Found", "<html>");
    let (found, requests) = lookup(vec![not_found(), http("200 OK", JACK)]).await;
    assert_eq!(found, Lookup::NotFound);
    assert!(
        requests[1].contains("status%2F20&"),
        "the witness: {requests:?}"
    );
    let (found, _) = lookup(vec![not_found(), not_found()]).await;
    assert_eq!(found, Lookup::Unavailable);
    let (found, _) = lookup(vec![not_found()]).await;
    assert_eq!(found, Lookup::Unavailable);
}

#[tokio::test]
async fn anything_else_is_no_answer() {
    let elsewhere =
        "HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:1/\r\nContent-Length: 0\r\n\r\n";
    for answer in [
        http("429 Too Many Requests", ""),
        http("500 Internal Server Error", JACK),
        http("403 Forbidden", ""),
        http("200 OK", "<html>maintenance</html>"),
        http("200 OK", &format!("{JACK}{}", " ".repeat(70_000))),
        elsewhere.to_owned(),
        "not http".to_owned(),
    ] {
        let (found, requests) = lookup(vec![answer.clone()]).await;
        assert_eq!(found, Lookup::Unavailable, "{answer:.60}");
        assert_eq!(requests.len(), 1);
    }
    let (found, _) = lookup(vec![]).await;
    assert_eq!(found, Lookup::Unavailable);
}

/// Asks the real X: `cargo test -p memecoin-worker --test oembed -- --ignored`.
#[tokio::test]
#[ignore = "needs the network"]
async fn the_real_endpoint_still_answers_as_expected() {
    use memecoin_worker::integrations::oembed::OEMBED_URL;
    let client = OembedClient::new(OEMBED_URL).unwrap();
    let Lookup::Found { author, .. } = client.lookup(&TWEET).await else {
        panic!("a known tweet was not found")
    };
    assert_eq!(author.as_str(), "Wikipedia");
    let missing = TweetRef {
        id: TWEET.id + 1,
        handle: None,
    };
    assert_eq!(client.lookup(&missing).await, Lookup::NotFound);
}
