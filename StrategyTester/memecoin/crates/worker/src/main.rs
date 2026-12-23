//! memecoin-worker binary: wires the settings, MongoDB and the ingestion loop together.
//! No business rule here: it only starts things and stops them.

use anyhow::{Context, Result};
use memecoin_worker::config::{Settings, without_secrets, ws_host_for_logs};
use memecoin_worker::handlers::{IngestConfig, SINK_TIMEOUT, run_ingestion};
use memecoin_worker::repositories::{
    MongoTokenSink, Readiness, WaitSchedule, unique_mint_index_exists, wait_until_ready,
};
use memecoin_worker::services::BreakerConfig;
use mongodb::Client;
use mongodb::bson::doc;
use mongodb::options::ClientOptions;
use std::time::Duration;
use tokio_util::sync::CancellationToken;
use tracing::info;
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> Result<()> {
    tracing_subscriber::fmt()
        .with_env_filter(without_secrets(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        ))
        .init();

    // Refuses to start on a bad value: the error names the variable, never its content.
    let settings = Settings::from_env().context("invalid configuration")?;

    let mut options = ClientOptions::parse(settings.mongodb_uri.expose())
        .await
        .context("cannot create the MongoDB client")?;
    // A write blocks the read loop until the driver finds a server (30 s by default): longer than
    // a `docker stop` grace period. Unless the URI sets its own value, give up after 5 s so a
    // shutdown signal is honoured quickly even while MongoDB is down.
    options
        .server_selection_timeout
        .get_or_insert(Duration::from_secs(5));
    // Installed before any slow step: a SIGTERM during the ping must not take the default path.
    let cancel = CancellationToken::new();
    tokio::spawn(cancel_on_signal(cancel.clone()));

    let client = Client::with_options(options).context("cannot create the MongoDB client")?;
    let database = client.database(&settings.mongodb_database);
    // The driver connects lazily: ping once so a wrong address fails now, not at the first token.
    database
        .run_command(doc! { "ping": 1 })
        .await
        .context("MongoDB does not answer")?;
    // The unique index on `tokens.mint` is created by the API (`syncIndexes`); without it two
    // racing upserts could store the same token twice. Wait for it (the API may still be
    // starting), then refuse to run rather than risk it.
    let schedule = WaitSchedule::default();
    let readiness: Readiness = wait_until_ready(
        "the unique index on `tokens.mint`",
        || unique_mint_index_exists(&database),
        schedule,
        &cancel,
    )
    .await
    .context("cannot list the indexes of `tokens`")?;
    match readiness {
        Readiness::Ready => {}
        Readiness::Cancelled => {
            info!("stopped while waiting for the `tokens.mint` index");
            return Ok(());
        }
        Readiness::GaveUp => anyhow::bail!(
            "the unique index on `tokens.mint` is still missing after {:?}: start memecoin-api (its syncIndexes creates it)",
            schedule.give_up_after
        ),
    }
    info!(
        database = %settings.mongodb_database,
        ws_host = %ws_host_for_logs(&settings.pumpportal_ws_url),
        "worker starting (read-only: it never signs nor sends a transaction)"
    );

    let config = IngestConfig {
        url: settings.pumpportal_ws_url,
        reconnect_min: settings.reconnect_min,
        reconnect_max: settings.reconnect_max,
        idle_timeout: settings.idle_timeout,
        healthy_after: Duration::from_secs(30),
        sink_breaker: BreakerConfig::default(),
        sink_timeout: SINK_TIMEOUT,
    };
    run_ingestion(&config, &MongoTokenSink::new(&database), &cancel).await;
    info!("worker stopped");
    Ok(())
}

/// Triggers the token on Ctrl-C (SIGINT) or SIGTERM (what `docker stop` and Kubernetes send).
async fn cancel_on_signal(cancel: CancellationToken) {
    let ctrl_c = tokio::signal::ctrl_c();
    #[cfg(unix)]
    {
        use tokio::signal::unix::{SignalKind, signal};
        match signal(SignalKind::terminate()) {
            Ok(mut term) => {
                tokio::select! { _ = ctrl_c => {}, _ = term.recv() => {} }
            }
            Err(_) => {
                let _ = ctrl_c.await;
            }
        }
    }
    #[cfg(not(unix))]
    {
        let _ = ctrl_c.await;
    }
    info!("shutdown signal received");
    cancel.cancel();
}
