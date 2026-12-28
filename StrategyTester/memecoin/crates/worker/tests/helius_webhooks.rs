//! The webhook client against a local HTTP server.

#[path = "common/http.rs"]
mod local;

use std::collections::BTreeSet;

use local::{http, server};
use memecoin_worker::config::Secret;
use memecoin_worker::integrations::helius_webhooks::{
    HeliusWebhooks, Webhook, WebhookFailure, Webhooks,
};

const LIST: &str = r#"[{"webhookID":"1b2c-3","wallet":"w","webhookURL":"https://me.example/hook","webhookType":"enhanced",
    "transactionTypes":["ANY"],"accountAddresses":["B","A"],"authHeader":"SECRET","active":true}]"#;

fn client(url: &str) -> HeliusWebhooks {
    HeliusWebhooks::new(url, Secret::new("KEY"), Secret::new("SECRET")).unwrap()
}

fn addresses() -> BTreeSet<String> {
    ["A", "B"].map(str::to_owned).into()
}

fn webhook(id: &str) -> Webhook {
    Webhook {
        id: id.into(),
        url: "https://me.example/hook".into(),
        kind: "enhanced".into(),
        addresses: addresses(),
        has_our_secret: true,
    }
}

#[tokio::test]
async fn reads_creates_and_updates() {
    let (url, requests) = server(vec![
        http("200 OK", LIST),
        http("200 OK", &LIST.replace("SECRET", "FORMER")),
        http("201 Created", "{}"),
        http("200 OK", "{}"),
    ])
    .await;
    let helius = client(&url);
    assert_eq!(helius.all().await.unwrap(), [webhook("1b2c-3")]);
    assert!(!helius.all().await.unwrap()[0].has_our_secret);
    helius
        .create("https://me.example/hook", &addresses())
        .await
        .unwrap();
    helius
        .update(&webhook("1b2c-3"), &addresses())
        .await
        .unwrap();
    assert_eq!(
        *requests.lock().unwrap(),
        [
            "GET /oembed?api-key=KEY HTTP/1.1",
            "GET /oembed?api-key=KEY HTTP/1.1",
            "POST /oembed?api-key=KEY HTTP/1.1",
            "PUT /oembed/1b2c-3?api-key=KEY HTTP/1.1",
        ]
    );
}

#[tokio::test]
async fn a_failure_never_shows_the_key_nor_the_secret() {
    let quoting = r#"[{"webhookID":1,"authHeader":"SECRET"}]"#;
    let (url, _) = server(vec![
        http("401 Unauthorized", LIST),
        http("200 OK", quoting),
    ])
    .await;
    let helius = client(&url);
    let refused = helius.all().await.unwrap_err();
    assert!(matches!(refused, WebhookFailure::Status(401)));
    let unreadable = helius.all().await.unwrap_err();
    assert!(matches!(unreadable, WebhookFailure::Shape));
    let unreachable = helius.all().await.unwrap_err();
    for error in [refused, unreadable, unreachable] {
        let shown = format!("{error} {error:?} {helius:?}");
        assert!(
            !shown.contains("KEY") && !shown.contains("SECRET"),
            "{shown}"
        );
    }
}

#[tokio::test]
async fn an_id_that_would_change_the_address_is_refused() {
    let (url, requests) = server(vec![http("200 OK", "{}")]).await;
    for id in ["", "../x", "a?b", "a/b"] {
        let refused = client(&url).update(&webhook(id), &addresses()).await;
        assert!(matches!(refused, Err(WebhookFailure::Shape)), "{id}");
    }
    assert!(requests.lock().unwrap().is_empty());
}
