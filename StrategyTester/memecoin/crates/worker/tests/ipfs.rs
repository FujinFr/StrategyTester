//! The IPFS client against a local HTTP server.

#[path = "common/http.rs"]
mod local;

use local::{http, server};
use memecoin_core::{Announced, Handle};
use memecoin_worker::integrations::ipfs::{AnnouncedAccounts, IpfsClient};

const CID: &str = "bafkreifix2dqxghx2y3kenfoulriyh4bmjzpnczfus4ahtevgtdbpghzwy";
const METADATA: &str = r#"{"name":"Lamiscope","twitter":"https://x.com/Lamiscope"}"#;

async fn announced(answers: Vec<String>) -> (Announced, Vec<String>) {
    let (url, requests) = server(answers).await;
    let found = IpfsClient::new(&url).unwrap().announced(CID).await;
    let requests = requests.lock().unwrap().clone();
    (found, requests)
}

fn lamiscope() -> Announced {
    Announced::Account(Handle::new("Lamiscope").unwrap())
}

#[tokio::test]
async fn reads_the_account_in_the_metadata() {
    let (found, requests) = announced(vec![http("200 OK", METADATA)]).await;
    assert_eq!(found, lamiscope());
    assert_eq!(requests, [format!("GET /oembed/{CID} HTTP/1.1")]);
}

#[tokio::test]
async fn anything_else_is_no_answer() {
    let elsewhere =
        "HTTP/1.1 302 Found\r\nLocation: http://127.0.0.1:1/\r\nContent-Length: 0\r\n\r\n";
    for answer in [
        http("429 Too Many Requests", METADATA),
        http("404 Not Found", ""),
        http("200 OK", "<html>maintenance</html>"),
        http("200 OK", &format!("{METADATA}{}", " ".repeat(70_000))),
        elsewhere.to_owned(),
    ] {
        let (found, requests) = announced(vec![answer.clone()]).await;
        assert_eq!(found, Announced::Unavailable, "{answer:.60}");
        assert_eq!(requests.len(), 1);
    }
    let (found, _) = announced(vec![]).await;
    assert_eq!(found, Announced::Unavailable);
}

/// Asks the real gateway: `cargo test -p memecoin-worker --test ipfs -- --ignored`.
#[tokio::test]
#[ignore = "needs the network"]
async fn the_real_gateway_still_answers_as_expected() {
    let client = IpfsClient::new("https://ipfs.filebase.io/ipfs").unwrap();
    assert_eq!(client.announced(CID).await, lamiscope());
}
