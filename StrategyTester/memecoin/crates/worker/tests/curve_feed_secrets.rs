//! The Helius API key never leaves the process: not in a log line, not in an error, not in a
//! report. Its own test binary, with ONE subscriber installed for the whole process, so that the
//! capture cannot miss a line because of how `tracing` caches which callsites are enabled.

mod common;

use std::io;
use std::sync::{Arc, Mutex, OnceLock};

use common::helius::{
    FakeHelius, HeliusOptions, curve_account, feed_config, notification, request,
};
use common::snapshots::FakeSnapshotSink;
use common::{address, wait_until};
use memecoin_worker::config::without_secrets;
use memecoin_worker::handlers::{run_curve_feed, start_channel};
use tokio_util::sync::CancellationToken;
use tracing_subscriber::EnvFilter;

const API_KEY: &str = "SECRETKEY-do-not-log-0123456789";

/// Everything the tracing macros wrote, all levels, from every thread.
#[derive(Clone, Default)]
struct LogCapture(Arc<Mutex<Vec<u8>>>);

impl io::Write for LogCapture {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        self.0.lock().unwrap().extend_from_slice(bytes);
        Ok(bytes.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

/// Installs the process-wide subscriber once and returns its capture.
fn logs() -> &'static LogCapture {
    static LOGS: OnceLock<LogCapture> = OnceLock::new();
    LOGS.get_or_init(|| {
        let capture = LogCapture::default();
        let writer = capture.clone();
        // `init`, as in `main`: it also captures what the libraries write through `log`.
        tracing_subscriber::fmt()
            .with_env_filter(without_secrets(EnvFilter::new("trace")))
            .with_ansi(false)
            .with_writer(move || writer.clone())
            .init();
        capture
    })
}

impl LogCapture {
    fn text(&self) -> String {
        String::from_utf8_lossy(&self.0.lock().unwrap()).into_owned()
    }
}

#[tokio::test]
async fn the_api_key_is_in_no_log_line_and_no_report_of_a_live_session() {
    let logs = logs();
    let server = FakeHelius::start(HeliusOptions::default()).await;
    let mut config = feed_config(format!("{}/?api-key={API_KEY}", server.url()));
    config.summary_every = std::time::Duration::from_millis(50);
    let (handle, requests) = start_channel(4);
    let cancel = CancellationToken::new();
    let sink = FakeSnapshotSink::default();
    let task = {
        let (config, sink, cancel) = (config.clone(), Arc::new(sink.clone()), cancel.clone());
        tokio::spawn(async move { run_curve_feed(&config, sink, requests, &cancel).await })
    };

    assert!(handle.start(request(1)));
    let subscription = server.wait_subscription(&address(1)).await;
    server.push("not json, to make the feed log a warning");
    server.push(notification(subscription, 10, &curve_account(1_000, false)));
    wait_until(|| sink.count() == 1).await;
    wait_until(|| logs.text().contains("curve feed summary")).await;
    cancel.cancel();
    let report = task.await.unwrap();

    let captured = logs.text();
    assert!(
        captured.contains("connected to the curve feed"),
        "{captured}"
    );
    assert!(
        captured.contains("ignoring an unusable frame"),
        "{captured}"
    );
    assert!(
        captured.contains("Server handshake done"),
        "the libraries' own lines are captured too: {captured}"
    );
    assert!(
        captured.contains("127.0.0.1"),
        "only the host is logged: {captured}"
    );
    for shown in [captured, format!("{report:?}"), format!("{config:?}")] {
        assert!(!shown.contains(API_KEY), "the key leaked: {shown}");
    }
}

#[tokio::test]
async fn the_api_key_is_in_no_log_line_and_no_error_of_a_failed_connection() {
    let logs = logs();
    let closed_port = std::net::TcpListener::bind("127.0.0.1:0")
        .unwrap()
        .local_addr()
        .unwrap();
    let config = feed_config(format!("ws://{closed_port}/?api-key={API_KEY}"));
    let (_handle, requests) = start_channel(4);

    let cancel = CancellationToken::new();
    let task = {
        let cancel = cancel.clone();
        tokio::spawn(async move {
            run_curve_feed(
                &config,
                Arc::new(FakeSnapshotSink::default()),
                requests,
                &cancel,
            )
            .await
        })
    };
    wait_until(|| logs.text().contains("connect: ")).await;
    cancel.cancel();
    let report = task.await.unwrap();

    for shown in [logs.text(), format!("{report:?}")] {
        assert!(!shown.contains(API_KEY), "the key leaked: {shown}");
    }
}
