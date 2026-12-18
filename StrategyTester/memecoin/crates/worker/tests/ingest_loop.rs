//! The ingestion loop against a fake PumpPortal server on 127.0.0.1: no internet, no database.

mod common;

use std::time::Duration;

use common::{
    Answer, BrokenSink, FakeSink, FlakySink, HangingSink, RejectingSink, Script, ScriptedSink,
    address, config_for, create_event, fake_server, wait_until,
};
use memecoin_worker::handlers::{SINK_ATTEMPTS, SUBSCRIBE_NEW_TOKEN, run_ingestion};
use memecoin_worker::services::BreakerConfig;
use tokio_util::sync::CancellationToken;

/// Runs the loop on its own tokio task so the test can watch it from outside.
fn spawn_loop(
    config: memecoin_worker::handlers::IngestConfig,
    sink: FakeSink,
    cancel: &CancellationToken,
) -> tokio::task::JoinHandle<()> {
    let cancel = cancel.clone();
    tokio::spawn(async move { run_ingestion(&config, &sink, &cancel).await })
}

async fn stop(handle: tokio::task::JoinHandle<()>, cancel: &CancellationToken) {
    cancel.cancel();
    tokio::time::timeout(Duration::from_secs(5), handle)
        .await
        .expect("the loop must stop within 5 s of the cancellation")
        .unwrap();
}

#[tokio::test]
async fn subscribes_then_stores_three_events_as_three_tokens() {
    let events = (1..=3).map(create_event).collect();
    let (addr, subscriptions) = fake_server(vec![Script::SendAndHold(events)]).await;
    let sink = FakeSink::default();
    let cancel = CancellationToken::new();
    let handle = spawn_loop(config_for(addr), sink.clone(), &cancel);

    wait_until(|| sink.count() == 3).await;
    stop(handle, &cancel).await;

    // Everything the client ever sent is the one free subscription (`subscribeTokenTrade` is
    // metered and must never appear on the wire).
    assert_eq!(
        *subscriptions.lock().unwrap(),
        vec![SUBSCRIBE_NEW_TOKEN.to_owned()]
    );
    let tokens = sink.tokens.lock().unwrap();
    let (event, _) = &tokens[&address(2)];
    assert_eq!(
        (event.name.as_str(), event.symbol.as_str()),
        ("Token 2", "T2")
    );
    assert_eq!(event.creator, address(1_002));
}

#[tokio::test]
async fn bad_messages_are_ignored_and_the_loop_keeps_going() {
    let messages = vec![
        "not json at all".to_owned(),
        r#"{"message":"Successfully subscribed to keys."}"#.to_owned(),
        r#"{"txType":"buy","mint":"x"}"#.to_owned(),
        r#"{"txType":"create","mint":"short"}"#.to_owned(),
        create_event(1),
        "[1,2,3]".to_owned(),
        create_event(2),
    ];
    let (addr, _) = fake_server(vec![Script::SendAndHold(messages)]).await;
    let sink = FakeSink::default();
    let cancel = CancellationToken::new();
    let handle = spawn_loop(config_for(addr), sink.clone(), &cancel);

    wait_until(|| sink.count() == 2).await;
    stop(handle, &cancel).await;
    assert_eq!(sink.count(), 2);
}

#[tokio::test]
async fn a_duplicate_event_stores_one_token() {
    // The sentinel (8) arrives after the duplicates: once it is stored they were all handled.
    let messages = vec![
        create_event(7),
        create_event(7),
        create_event(7),
        create_event(8),
    ];
    let (addr, _) = fake_server(vec![Script::SendAndHold(messages)]).await;
    let sink = FakeSink::default();
    let cancel = CancellationToken::new();
    let handle = spawn_loop(config_for(addr), sink.clone(), &cancel);

    wait_until(|| sink.count() == 2).await;
    stop(handle, &cancel).await;
    assert_eq!(sink.count(), 2);
}

#[tokio::test]
async fn a_cut_connection_is_reopened_and_the_subscription_sent_again() {
    let (addr, subscriptions) = fake_server(vec![
        Script::SendAndDrop(vec![create_event(1), create_event(2)]),
        Script::SendAndHold(vec![create_event(3)]),
    ])
    .await;
    let sink = FakeSink::default();
    let cancel = CancellationToken::new();
    let handle = spawn_loop(config_for(addr), sink.clone(), &cancel);

    wait_until(|| sink.count() == 3).await;
    stop(handle, &cancel).await;

    let subs = subscriptions.lock().unwrap();
    assert_eq!(subs.len(), 2, "one subscription per connection");
    assert!(subs.iter().all(|s| s == SUBSCRIBE_NEW_TOKEN));
}

#[tokio::test]
async fn it_retries_when_the_server_is_unreachable_then_connects() {
    // Reserve a port, close it, start the loop (connection refused), then bring the server up.
    let probe = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = probe.local_addr().unwrap();
    drop(probe);

    let sink = FakeSink::default();
    let cancel = CancellationToken::new();
    let handle = spawn_loop(config_for(addr), sink.clone(), &cancel);
    tokio::time::sleep(Duration::from_millis(150)).await; // several refused attempts

    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    tokio::spawn(async move {
        let (stream, _) = listener.accept().await.unwrap();
        let mut ws = tokio_tungstenite::accept_async(stream).await.unwrap();
        use futures_util::{SinkExt, StreamExt};
        let _ = ws.next().await;
        ws.send(tokio_tungstenite::tungstenite::Message::text(create_event(
            9,
        )))
        .await
        .unwrap();
        while let Some(Ok(_)) = ws.next().await {}
    });

    wait_until(|| sink.count() == 1).await;
    stop(handle, &cancel).await;
}

#[tokio::test]
async fn a_silent_connection_is_dropped_after_the_idle_timeout() {
    let (addr, subscriptions) = fake_server(vec![
        Script::SendAndHold(vec![]), // says nothing at all
        Script::SendAndHold(vec![create_event(4)]),
    ])
    .await;
    let mut config = config_for(addr);
    config.idle_timeout = Duration::from_millis(150);
    let sink = FakeSink::default();
    let cancel = CancellationToken::new();
    let handle = spawn_loop(config, sink.clone(), &cancel);

    wait_until(|| sink.count() == 1).await;
    stop(handle, &cancel).await;
    assert_eq!(subscriptions.lock().unwrap().len(), 2);
}

#[tokio::test]
async fn a_failing_sink_does_not_stop_the_loop() {
    // Three events over two connections: the loop keeps reading after every failed write
    // (each one is tried `SINK_ATTEMPTS` times, then given up).
    let (addr, _) = fake_server(vec![
        Script::SendAndDrop(vec![create_event(1), create_event(2)]),
        Script::SendAndHold(vec![create_event(3)]),
    ])
    .await;
    let cancel = CancellationToken::new();
    let config = config_for(addr);
    let token = cancel.clone();
    let sink = BrokenSink::default();
    let calls = std::sync::Arc::clone(&sink.calls);
    let handle = tokio::spawn(async move { run_ingestion(&config, &sink, &token).await });

    wait_until(|| calls.load(std::sync::atomic::Ordering::SeqCst) == 3 * SINK_ATTEMPTS).await;
    assert!(!handle.is_finished(), "a sink error must not end the loop");
    stop(handle, &cancel).await;
}

#[tokio::test]
async fn a_temporary_database_error_is_retried_and_the_token_is_kept() {
    // Two failures then success: within the `SINK_ATTEMPTS` budget, nothing is lost.
    let (addr, _) = fake_server(vec![Script::SendAndHold(vec![create_event(1)])]).await;
    let cancel = CancellationToken::new();
    let config = config_for(addr);
    let token = cancel.clone();
    let sink = FlakySink::new(SINK_ATTEMPTS - 1);
    let (stored, calls) = (sink.inner.clone(), std::sync::Arc::clone(&sink.calls));
    let handle = tokio::spawn(async move { run_ingestion(&config, &sink, &token).await });

    wait_until(|| stored.count() == 1).await;
    assert_eq!(
        calls.load(std::sync::atomic::Ordering::SeqCst),
        SINK_ATTEMPTS
    );
    stop(handle, &cancel).await;
}

#[tokio::test]
async fn a_token_is_dropped_once_the_retries_are_used_up_and_the_next_one_is_kept() {
    // Event 1 fails every attempt (lost, by decision); event 2 then goes through.
    let (addr, _) = fake_server(vec![Script::SendAndHold(vec![
        create_event(1),
        create_event(2),
    ])])
    .await;
    let cancel = CancellationToken::new();
    let config = config_for(addr);
    let token = cancel.clone();
    let sink = FlakySink::new(SINK_ATTEMPTS);
    let stored = sink.inner.clone();
    let handle = tokio::spawn(async move { run_ingestion(&config, &sink, &token).await });

    wait_until(|| stored.count() == 1).await;
    assert!(stored.tokens.lock().unwrap().contains_key(&address(2)));
    stop(handle, &cancel).await;
}

#[tokio::test]
async fn a_hanging_database_does_not_block_shutdown() {
    let (addr, _) = fake_server(vec![Script::SendAndHold(vec![create_event(1)])]).await;
    let cancel = CancellationToken::new();
    let config = config_for(addr);
    let token = cancel.clone();
    let handle =
        tokio::spawn(async move { run_ingestion(&config, &HangingSink::default(), &token).await });

    tokio::time::sleep(Duration::from_millis(200)).await; // the write is now stuck
    stop(handle, &cancel).await; // must end well under the 5 s guard
}

#[tokio::test]
async fn a_connection_that_only_pings_is_dropped_after_the_idle_timeout() {
    use futures_util::{SinkExt, StreamExt};
    use std::sync::Arc;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use tokio_tungstenite::tungstenite::Message;

    // Pings keep the TCP link alive but carry no token: that is a dead subscription.
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let connections = Arc::new(AtomicUsize::new(0));
    let counted = Arc::clone(&connections);
    tokio::spawn(async move {
        loop {
            let Ok((stream, _)) = listener.accept().await else {
                return;
            };
            let Ok(mut ws) = tokio_tungstenite::accept_async(stream).await else {
                continue;
            };
            counted.fetch_add(1, Ordering::SeqCst);
            tokio::spawn(async move {
                loop {
                    tokio::select! {
                        () = tokio::time::sleep(Duration::from_millis(40)) => {
                            if ws.send(Message::Ping(vec![1].into())).await.is_err() {
                                return;
                            }
                        }
                        frame = ws.next() => {
                            if !matches!(frame, Some(Ok(_))) {
                                return;
                            }
                        }
                    }
                }
            });
        }
    });
    let mut config = config_for(addr);
    config.idle_timeout = Duration::from_millis(200);
    let cancel = CancellationToken::new();
    let handle = spawn_loop(config, FakeSink::default(), &cancel);

    wait_until(|| connections.load(Ordering::SeqCst) >= 2).await;
    stop(handle, &cancel).await;
}

#[tokio::test]
async fn cancellation_stops_the_loop_even_while_waiting_to_reconnect() {
    // Nothing listens: the loop is in its backoff sleep when the token fires.
    let probe = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = probe.local_addr().unwrap();
    drop(probe);
    let mut config = config_for(addr);
    config.reconnect_min = Duration::from_secs(30);
    config.reconnect_max = Duration::from_secs(30);
    let cancel = CancellationToken::new();
    let token = cancel.clone();
    let sink = FakeSink::default();
    let handle = tokio::spawn(async move { run_ingestion(&config, &sink, &token).await });

    tokio::time::sleep(Duration::from_millis(100)).await;
    stop(handle, &cancel).await;
}

#[tokio::test]
async fn an_oversized_message_is_refused_without_crashing() {
    let huge = format!(r#"{{"message":"{}"}}"#, "a".repeat(400 * 1024));
    let (addr, _) = fake_server(vec![
        Script::SendAndHold(vec![huge]),
        Script::SendAndHold(vec![create_event(5)]),
    ])
    .await;
    let sink = FakeSink::default();
    let cancel = CancellationToken::new();
    let handle = spawn_loop(config_for(addr), sink.clone(), &cancel);

    // The first connection is cut by the size limit; the loop reconnects and carries on.
    wait_until(|| sink.count() == 1).await;
    stop(handle, &cancel).await;
}

#[tokio::test]
async fn an_open_breaker_skips_tokens_without_waiting_on_the_database() {
    // Two tokens lost in a row open the breaker; the next three are skipped at once (never
    // written), then the cut connection is reopened: still open, nothing written either.
    let (addr, subscriptions) = fake_server(vec![
        Script::SendAndDrop((1..=5).map(create_event).collect()),
        Script::SendAndHold(vec![create_event(6)]),
    ])
    .await;
    let cancel = CancellationToken::new();
    let mut config = config_for(addr);
    config.sink_breaker = BreakerConfig {
        open_after: 2,
        cooldown: Duration::from_secs(60),
    };
    let token = cancel.clone();
    let sink = BrokenSink::default();
    let calls = std::sync::Arc::clone(&sink.calls);
    let handle = tokio::spawn(async move { run_ingestion(&config, &sink, &token).await });

    wait_until(|| subscriptions.lock().unwrap().len() == 2).await;
    tokio::time::sleep(Duration::from_millis(200)).await; // event 6 has been read by now
    assert_eq!(
        calls.load(std::sync::atomic::Ordering::SeqCst),
        2 * SINK_ATTEMPTS,
        "only the two tokens before the breaker opened were tried"
    );
    stop(handle, &cancel).await;
}

#[tokio::test]
async fn after_the_cooldown_one_probe_write_closes_the_breaker() {
    // Tokens 1 and 2 are lost (every attempt fails): the breaker opens. Token 3 arrives inside
    // the cooldown: skipped, never written. Token 4 arrives after it: the probe, written.
    let (addr, _) = fake_server(vec![
        Script::SendAndDrop(vec![create_event(1), create_event(2), create_event(3)]),
        Script::WaitThenHold(Duration::from_millis(600), vec![create_event(4)]),
    ])
    .await;
    let cancel = CancellationToken::new();
    let mut config = config_for(addr);
    config.sink_breaker = BreakerConfig {
        open_after: 2,
        cooldown: Duration::from_millis(400),
    };
    let token = cancel.clone();
    let sink = FlakySink::new(2 * SINK_ATTEMPTS);
    let stored = sink.inner.clone();
    let calls = std::sync::Arc::clone(&sink.calls);
    let handle = tokio::spawn(async move { run_ingestion(&config, &sink, &token).await });

    wait_until(|| stored.count() == 1).await;
    {
        let tokens = stored.tokens.lock().unwrap();
        assert!(tokens.contains_key(&address(4)), "the probe was written");
        assert!(
            !tokens.contains_key(&address(3)),
            "skipped inside the cooldown"
        );
    }
    assert_eq!(
        calls.load(std::sync::atomic::Ordering::SeqCst),
        2 * SINK_ATTEMPTS + 1,
        "token 3 never reached the sink; one probe, nothing else"
    );
    stop(handle, &cancel).await;
}

#[tokio::test]
async fn timed_out_writes_open_the_breaker_too() {
    // A database that hangs: each write is cut by the sink timeout. After two, the breaker opens
    // and the next tokens are not even tried.
    let (addr, subscriptions) = fake_server(vec![Script::SendAndHold(
        (1..=4).map(create_event).collect(),
    )])
    .await;
    let cancel = CancellationToken::new();
    let mut config = config_for(addr);
    config.sink_breaker = BreakerConfig {
        open_after: 2,
        cooldown: Duration::from_secs(60),
    };
    config.sink_timeout = Duration::from_millis(100);
    let token = cancel.clone();
    let sink = HangingSink::default();
    let calls = std::sync::Arc::clone(&sink.calls);
    let handle = tokio::spawn(async move { run_ingestion(&config, &sink, &token).await });

    wait_until(|| subscriptions.lock().unwrap().len() == 1).await;
    wait_until(|| calls.load(std::sync::atomic::Ordering::SeqCst) == 2).await;
    // Without the breaker, tokens 3 and 4 would each start a write within 2 × 100 ms.
    tokio::time::sleep(Duration::from_millis(400)).await;
    assert_eq!(calls.load(std::sync::atomic::Ordering::SeqCst), 2);
    stop(handle, &cancel).await;
}

#[tokio::test]
async fn refused_tokens_are_not_retried_and_never_open_the_breaker() {
    // Every token is refused as a bad document: one call each (no retry), and the breaker stays
    // closed however many there are — a poison token must not starve the healthy ones.
    let (addr, _) = fake_server(vec![Script::SendAndHold(
        (1..=5).map(create_event).collect(),
    )])
    .await;
    let cancel = CancellationToken::new();
    let mut config = config_for(addr);
    config.sink_breaker = BreakerConfig {
        open_after: 1,
        cooldown: Duration::from_secs(60),
    };
    let token = cancel.clone();
    let sink = RejectingSink::default();
    let calls = std::sync::Arc::clone(&sink.calls);
    let handle = tokio::spawn(async move { run_ingestion(&config, &sink, &token).await });

    wait_until(|| calls.load(std::sync::atomic::Ordering::SeqCst) == 5).await;
    stop(handle, &cancel).await;
}

#[tokio::test]
async fn a_refused_probe_closes_the_breaker_so_one_later_loss_does_not_reopen_it() {
    // Tokens 1 and 2 are lost: the breaker opens. After the cooldown, token 3 (the probe) is
    // refused: the database answered, so the breaker closes and the count of losses restarts.
    // Token 4 is lost: one loss, below the threshold of 2. Token 5 must therefore be written.
    let (addr, _) = fake_server(vec![
        Script::SendAndDrop(vec![create_event(1), create_event(2)]),
        Script::WaitThenHold(
            Duration::from_millis(600),
            vec![create_event(3), create_event(4), create_event(5)],
        ),
    ])
    .await;
    let cancel = CancellationToken::new();
    let mut config = config_for(addr);
    config.sink_breaker = BreakerConfig {
        open_after: 2,
        cooldown: Duration::from_millis(400),
    };
    let token = cancel.clone();
    let mut script = vec![Answer::Fail; 2 * SINK_ATTEMPTS];
    script.push(Answer::Refuse);
    script.extend(vec![Answer::Fail; SINK_ATTEMPTS]);
    let sink = ScriptedSink::new(script);
    let stored = sink.inner.clone();
    let calls = std::sync::Arc::clone(&sink.calls);
    let handle = tokio::spawn(async move { run_ingestion(&config, &sink, &token).await });

    wait_until(|| stored.count() == 1).await;
    assert!(
        stored.tokens.lock().unwrap().contains_key(&address(5)),
        "token 5 was written: the breaker stayed closed after one loss"
    );
    assert_eq!(
        calls.load(std::sync::atomic::Ordering::SeqCst),
        3 * SINK_ATTEMPTS + 2
    );
    stop(handle, &cancel).await;
}
