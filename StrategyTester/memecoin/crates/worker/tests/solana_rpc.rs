//! The RPC client against a local HTTP server.

#[path = "common/http.rs"]
mod local;

use local::{http, server};
use memecoin_worker::config::Secret;
use memecoin_worker::integrations::solana_rpc::{ChainReader, CurveReader, RpcClient, RpcFailure};

const KEY: &str = "very-secret";

async fn client(answers: Vec<String>) -> RpcClient {
    let (url, _) = server(answers).await;
    RpcClient::new(Secret::new(format!("{url}?api-key={KEY}"))).unwrap()
}

#[tokio::test]
async fn a_page_is_read() {
    let body = r#"{"jsonrpc":"2.0","id":1,"result":{"data":[
        {"slot":7,"transactionIndex":3,"meta":{"err":null,"logMessages":[]}}],"paginationToken":null}}"#;
    let page = client(vec![http("200 OK", body)])
        .await
        .page("CURVE", None, None)
        .await
        .unwrap();
    assert_eq!(page.transactions.len(), 1);
    assert_eq!(page.next, None);
}

#[tokio::test]
async fn an_answer_about_other_curves_is_refused() {
    let body = r#"{"jsonrpc":"2.0","id":1,"result":{"context":{"slot":1},"value":[null]}}"#;
    let client = client(vec![http("200 OK", body), http("200 OK", body)]).await;
    assert_eq!(client.curves(&["A"]).await.unwrap(), [None]);
    let refused = client.curves(&["A", "B"]).await.unwrap_err();
    assert!(refused.is_billed(), "{refused}");
}

#[tokio::test]
async fn no_failure_shows_the_api_key() {
    let refused = client(vec![http("429 Too Many Requests", "")]).await;
    let error = refused.page("CURVE", None, None).await.unwrap_err();
    assert!(matches!(error, RpcFailure::Status(429)));
    let silent = client(vec![]).await;
    let garbled = client(vec!["not http".to_owned()]).await;
    let cut = client(vec![
        "HTTP/1.1 200 OK\r\nContent-Length: 50\r\n\r\n{".to_owned(),
    ])
    .await;
    for client in [silent, garbled, cut] {
        let error = client.mint("MINT").await.unwrap_err();
        let text = format!("{error} {error:?}");
        assert!(!text.contains(KEY), "{text}");
        assert!(matches!(error, RpcFailure::Http(_)), "{text}");
    }
}

/// Asks a public node: `cargo test -p memecoin-worker --test solana_rpc -- --ignored`.
#[tokio::test]
#[ignore = "needs the network"]
async fn a_real_mint_is_read() {
    let client = RpcClient::new(Secret::new("https://api.mainnet-beta.solana.com")).unwrap();
    let mint = "D1WUChr7t3Qi9CFnKK9KDwDTMdbZgj1KjrWtgk8kpump";
    let account = client.mint(mint).await.unwrap();
    assert!(account.supply <= 1_000_000_000_000_000);
    assert!(!account.authorities.mint_active && !account.authorities.freeze_active);
}
