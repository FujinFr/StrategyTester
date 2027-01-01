//! memecoin-worker binary: wires the settings, MongoDB, the ingestion loop and the curve feed together.
//! No business rule here: it only starts things and stops them.

use anyhow::{Context, Result};
use memecoin_core::ValidPaperConfig;
use memecoin_worker::config::{
    AnalysisSettings, FIRST_VERDICT_SECS, PaperSettings, Settings, SnapshotSettings,
    TelegramSettings, TweetSettings, WebhookSettings, without_secrets, ws_host_for_logs,
};
use memecoin_worker::handlers::{
    ALERT_QUEUE, ANALYSIS_QUEUE, AlertSender, AnalysedCurves, AnalysedTokens, AnalysisConfig,
    AnalysisEvent, AnalysisSender, FeedConfig, FilteredBuys, FollowRequest, IngestConfig,
    LinkedTweetRequests, PaperStats, SIGNAL_QUEUE, SINK_TIMEOUT, START_QUEUE, SignalSender,
    SignalSink, TrackerHandle, alert_channel, analysis_channel, ingest_and_follow, run_alerts,
    run_analysis, run_ingestion, run_market_hype, run_paper, run_performance, run_reputations,
    run_returns, run_tweet_verifications, run_wallet_events, run_webhook_sync, run_x_accounts,
    signal_channel, start_channel,
};
use memecoin_worker::integrations::choose_tls_provider;
use memecoin_worker::integrations::helius_webhooks::{HELIUS_WEBHOOKS_URL, HeliusWebhooks};
use memecoin_worker::integrations::hyperliquid::{HYPERLIQUID_INFO_URL, HyperliquidClient};
use memecoin_worker::integrations::ipfs::IpfsClient;
use memecoin_worker::integrations::oembed::{OEMBED_URL, OembedClient};
use memecoin_worker::integrations::solana_rpc::RpcClient;
use memecoin_worker::integrations::telegram::{TELEGRAM_URL, Telegram};
use memecoin_worker::repositories::{
    MongoAssessmentStore, MongoHypeStore, MongoPaperStore, MongoPerformanceStore,
    MongoReputationStore, MongoReturnStore, MongoSnapshotWriter, MongoTokenSink, MongoTweetStore,
    MongoWalletJobs, MongoWatchedWallets, MongoXAccountStore, PaperSignal, Readiness, WaitSchedule,
    unique_assessment_index_exists, unique_mint_index_exists, unique_paper_indexes_exist,
    unique_return_index_exists, unique_snapshot_index_exists, unique_tweet_request_index_exists,
    unique_wallet_trade_index_exists, wait_until_ready,
};
use memecoin_worker::services::{Alert, BreakerConfig, Rules, Schedule};
use mongodb::Client;
use mongodb::Database;
use mongodb::bson::doc;
use mongodb::options::ClientOptions;
use std::future::Future;
use std::num::NonZeroU64;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use tokio_util::sync::CancellationToken;
use tracing::{error, info};
use tracing_subscriber::EnvFilter;

#[tokio::main]
async fn main() -> Result<()> {
    choose_tls_provider();
    tracing_subscriber::fmt()
        .with_env_filter(without_secrets(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        ))
        .init();

    // Refuses to start on a bad value: the error names the variable, never its content.
    let settings: Settings = Settings::from_env().context("invalid configuration")?;

    let mut options: ClientOptions = ClientOptions::parse(settings.mongodb_uri.expose())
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

    let client: Client =
        Client::with_options(options).context("cannot create the MongoDB client")?;
    let database: Database = client.database(&settings.mongodb_database);
    // The driver connects lazily: ping once so a wrong address fails now, not at the first token.
    database
        .run_command(doc! { "ping": 1 })
        .await
        .context("MongoDB does not answer")?;
    // The unique indexes are created by the API (`syncIndexes`); without them two racing writes
    // could store the same token, or the same snapshot, twice.
    let mint_index = || unique_mint_index_exists(&database);
    if !wait_for_index("tokens.mint", mint_index, &cancel).await? {
        return Ok(());
    }
    let snapshot_index = || unique_snapshot_index_exists(&database);
    if settings.snapshots.is_some()
        && !wait_for_index(
            "curvesnapshots.{token, capturedAt}",
            snapshot_index,
            &cancel,
        )
        .await?
    {
        return Ok(());
    }
    let assessment_index = || unique_assessment_index_exists(&database);
    if settings.analysis.is_some()
        && !wait_for_index("tokenassessments.mint", assessment_index, &cancel).await?
    {
        return Ok(());
    }
    let returns_credits: Option<NonZeroU64> = settings
        .analysis
        .as_ref()
        .and_then(|analysis| analysis.returns_monthly_credits);
    let return_index = || unique_return_index_exists(&database);
    if returns_credits.is_some()
        && !wait_for_index("tokenreturns.mint", return_index, &cancel).await?
    {
        return Ok(());
    }
    let paper_indexes = || unique_paper_indexes_exist(&database);
    if settings.paper.is_some()
        && !wait_for_index(
            "paperpositions.{mint, signalAt} and papertrades.{positionId, side}",
            paper_indexes,
            &cancel,
        )
        .await?
    {
        return Ok(());
    }
    let request_index = || unique_tweet_request_index_exists(&database);
    if settings.tweets.is_some()
        && !wait_for_index(
            "tweetverifications.{tweetId, account, mint}",
            request_index,
            &cancel,
        )
        .await?
    {
        return Ok(());
    }
    let trade_index = || unique_wallet_trade_index_exists(&database);
    if !wait_for_index("wallettrades.{signature, wallet}", trade_index, &cancel).await? {
        return Ok(());
    }
    info!(
        database = %settings.mongodb_database,
        ws_host = %ws_host_for_logs(&settings.pumpportal_ws_url),
        curve_snapshots = settings.snapshots.is_some(),
        token_analysis = settings.analysis.is_some(),
        returns_per_verdict = returns_credits.is_some(),
        paper_trading = settings.paper.is_some(),
        webhook_sync = settings.webhook.is_some(),
        telegram_alerts = settings.telegram.is_some(),
        tweet_verification = settings.tweets.is_some(),
        trusted_x_accounts = settings.tweets.as_ref().map_or(0, |tweets| tweets.known_accounts.len()),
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
    let simulation: Option<ValidPaperConfig> = settings.paper.map(|paper| paper.simulation);
    let (signals, paper) = match settings.paper {
        None => (None, None),
        Some(paper) => {
            let (signals, task) = start_paper(&database, paper, &cancel);
            (Some(signals), Some(task))
        }
    };
    let (alerts, messages): (Option<AlertSender>, Option<JoinHandle<()>>) = settings
        .telegram
        .map(|telegram| start_alerts(telegram, &cancel))
        .transpose()?
        .unzip();
    let wallets: JoinHandle<()> =
        start_wallet_events(&database, settings.tweets.as_ref(), alerts.clone(), &cancel)?;
    let market: JoinHandle<()> = start_market_hype(&database, &cancel)?;
    let reputations: JoinHandle<()> = start_reputations(&database, &cancel);
    let webhook: Option<JoinHandle<()>> = settings
        .webhook
        .map(|webhook| start_webhook_sync(&database, webhook, &cancel))
        .transpose()?;
    let x_accounts: Option<JoinHandle<()>> = settings
        .tweets
        .as_ref()
        .map(|tweets| start_x_accounts(&database, &tweets.ipfs_gateway, &cancel))
        .transpose()?;
    let tweets: Option<JoinHandle<()>> = settings
        .tweets
        .map(|tweets| start_tweets(&database, tweets, &cancel))
        .transpose()?;
    let returns: Option<JoinHandle<()>> = settings
        .analysis
        .as_ref()
        .zip(returns_credits)
        .map(|(analysis, credits)| start_returns(&database, analysis, credits, &cancel))
        .transpose()?;
    let (tracker, requests): (TrackerHandle, mpsc::Receiver<FollowRequest>) =
        start_channel(START_QUEUE);
    let buys: Option<FilteredBuys> = signals
        .clone()
        .zip(simulation)
        .map(|(signals, simulation)| FilteredBuys::new(signals, tracker.clone(), &simulation));
    let is_buying_on_verdicts: bool = buys.is_some() && settings.analysis.is_some();
    let (analysis_events, analysis) = match (settings.analysis, &settings.snapshots) {
        (Some(analysis), Some(snapshots)) => {
            let (events, task) =
                start_analysis(&database, analysis, snapshots, buys, alerts, &cancel)?;
            (Some(events), Some(task))
        }
        _ => (None, None),
    };
    let tokens: SignalSink<MongoTokenSink> =
        SignalSink::new(MongoTokenSink::new(&database), signals);
    let tokens: AnalysedTokens<SignalSink<MongoTokenSink>> =
        AnalysedTokens::new(tokens, analysis_events.clone());
    match &settings.snapshots {
        None => run_ingestion(&config, &tokens, &cancel).await,
        Some(snapshots) => {
            let feed: FeedConfig = FeedConfig::from_settings(
                snapshots,
                settings.reconnect_min,
                settings.reconnect_max,
            );
            let feed: FeedConfig = if is_buying_on_verdicts {
                feed.past_the_last_verdict()
            } else {
                feed
            };
            let writer: MongoSnapshotWriter =
                MongoSnapshotWriter::new(&database, snapshots.raw_life);
            let curves: AnalysedCurves<MongoSnapshotWriter> =
                AnalysedCurves::new(writer, analysis_events);
            let follow = (tracker, requests);
            ingest_and_follow(&config, tokens, feed, Arc::new(curves), follow, &cancel).await;
        }
    }
    if let Some(task) = analysis {
        let _ = task.await; // its failure is already logged
    }
    if let Some(task) = paper {
        let _ = task.await; // its failure is already logged
    }
    if let Some(task) = tweets {
        let _ = task.await; // same
    }
    if let Some(task) = x_accounts {
        let _ = task.await; // same
    }
    if let Some(task) = webhook {
        let _ = task.await; // same
    }
    if let Some(task) = returns {
        let _ = task.await; // same
    }
    if let Some(task) = messages {
        let _ = task.await; // same
    }
    let _ = wallets.await; // same
    let _ = market.await; // same
    let _ = reputations.await; // same
    info!("worker stopped");
    Ok(())
}

/// Starts the simulation and its results, each in its own task: if one dies, the other goes on, and
/// the tokens and their curves are still stored.
fn start_paper(
    database: &Database,
    settings: PaperSettings,
    cancel: &CancellationToken,
) -> (SignalSender, JoinHandle<()>) {
    let (sender, signals): (SignalSender, mpsc::Receiver<PaperSignal>) =
        signal_channel(SIGNAL_QUEUE);
    let store: MongoPaperStore = MongoPaperStore::new(database);
    let results: MongoPerformanceStore = MongoPerformanceStore::new(database);
    let stop: CancellationToken = cancel.clone();
    let simulation: JoinHandle<PaperStats> =
        tokio::spawn(async move { run_paper(store, settings.simulation, signals, &stop).await });
    let stop: CancellationToken = cancel.clone();
    let reporting: JoinHandle<()> = tokio::spawn(async move {
        run_performance(results, settings.initial_capital_lamports, &stop).await;
    });
    // Watched by another task, so that a crash is logged when it happens and not at the stop.
    let task: JoinHandle<()> = tokio::spawn(async move {
        let simulation = async {
            if let Err(e) = simulation.await {
                error!(error = %e, "the paper trading died: tokens and curves are still stored");
            }
        };
        let reporting = async {
            if let Err(e) = reporting.await {
                error!(error = %e, "the paper results died: the simulation goes on");
            }
        };
        tokio::join!(simulation, reporting);
    });
    (sender, task)
}

/// Starts the analysis of the new tokens in its own task: if it dies, they are still stored.
fn start_analysis(
    database: &Database,
    settings: AnalysisSettings,
    snapshots: &SnapshotSettings,
    buys: Option<FilteredBuys>,
    alerts: Option<AlertSender>,
    cancel: &CancellationToken,
) -> Result<(AnalysisSender, JoinHandle<()>)> {
    let (sender, events): (AnalysisSender, mpsc::Receiver<AnalysisEvent>) =
        analysis_channel(ANALYSIS_QUEUE);
    let store: MongoAssessmentStore = MongoAssessmentStore::new(database);
    let chain: RpcClient =
        RpcClient::new(settings.helius_http_url).context("cannot create the HTTP client")?;
    let config = AnalysisConfig {
        schedule: Schedule {
            first: FIRST_VERDICT_SECS,
            every: settings.every.as_secs(),
            window: snapshots.window.as_secs(),
        },
        max_tokens: snapshots.max_live,
        rules: Rules::default(),
        monthly_credits: settings.monthly_credits,
        follows_prices: settings.returns_monthly_credits.is_some(),
    };
    let stop: CancellationToken = cancel.clone();
    let verdicts: JoinHandle<()> = tokio::spawn(async move {
        run_analysis(config, chain, store, buys, alerts, events, &stop).await
    });
    // Watched by another task, so that a crash is logged when it happens and not at the stop.
    let task: JoinHandle<()> = tokio::spawn(async move {
        if let Err(e) = verdicts.await {
            error!(error = %e, "the analysis died: tokens and curves are still stored");
        }
    });
    Ok((sender, task))
}

/// Sends the alerts to Telegram, in its own task.
fn start_alerts(
    settings: TelegramSettings,
    cancel: &CancellationToken,
) -> Result<(AlertSender, JoinHandle<()>)> {
    let telegram: Telegram = Telegram::new(TELEGRAM_URL, settings.bot_token, &settings.chat_id)
        .context("cannot create the HTTP client")?;
    let (sender, alerts): (AlertSender, mpsc::Receiver<Alert>) = alert_channel(ALERT_QUEUE);
    let stop: CancellationToken = cancel.clone();
    let messages: JoinHandle<()> =
        tokio::spawn(async move { run_alerts(telegram, alerts, &stop).await });
    // Watched by another task, so that a crash is logged when it happens and not at the stop.
    let task: JoinHandle<()> = tokio::spawn(async move {
        if let Err(e) = messages.await {
            error!(error = %e, "the alerts died: the rest goes on");
        }
    });
    Ok((sender, task))
}

/// Reads the prices after the final verdicts, in its own task.
fn start_returns(
    database: &Database,
    analysis: &AnalysisSettings,
    monthly_credits: NonZeroU64,
    cancel: &CancellationToken,
) -> Result<JoinHandle<()>> {
    let store: MongoReturnStore = MongoReturnStore::new(database);
    let chain: RpcClient = RpcClient::new(analysis.helius_http_url.clone())
        .context("cannot create the HTTP client")?;
    let stop: CancellationToken = cancel.clone();
    let rounds: JoinHandle<()> =
        tokio::spawn(async move { run_returns(store, chain, monthly_credits, &stop).await });
    // Watched by another task, so that a crash is logged when it happens and not at the stop.
    Ok(tokio::spawn(async move {
        if let Err(e) = rounds.await {
            error!(error = %e, "the returns per verdict died: the rest goes on");
        }
    }))
}

/// Reads the events of the watched wallets in its own task. Always on: without a Helius webhook the
/// queue stays empty.
fn start_wallet_events(
    database: &Database,
    tweets: Option<&TweetSettings>,
    alerts: Option<AlertSender>,
    cancel: &CancellationToken,
) -> Result<JoinHandle<()>> {
    let store: MongoWalletJobs = MongoWalletJobs::new(database);
    let linked = match tweets {
        Some(settings) => Some(LinkedTweetRequests {
            tweets: MongoTweetStore::new(database),
            links: IpfsClient::new(&settings.ipfs_gateway)
                .context("cannot create the HTTP client")?,
        }),
        None => None,
    };
    let stop: CancellationToken = cancel.clone();
    let events: JoinHandle<()> =
        tokio::spawn(async move { run_wallet_events(store, linked, alerts, &stop).await });
    // Watched by another task, so that a crash is logged when it happens and not at the stop.
    Ok(tokio::spawn(async move {
        if let Err(e) = events.await {
            error!(error = %e, "the wallet events died: the rest goes on");
        }
    }))
}

/// Measures how hot the market is, in its own task. Always on: it needs no key.
fn start_market_hype(database: &Database, cancel: &CancellationToken) -> Result<JoinHandle<()>> {
    let store: MongoHypeStore = MongoHypeStore::new(database);
    let prices: HyperliquidClient =
        HyperliquidClient::new(HYPERLIQUID_INFO_URL).context("cannot create the HTTP client")?;
    let stop: CancellationToken = cancel.clone();
    let reports: JoinHandle<()> =
        tokio::spawn(async move { run_market_hype(store, prices, &stop).await });
    // Watched by another task, so that a crash is logged when it happens and not at the stop.
    Ok(tokio::spawn(async move {
        if let Err(e) = reports.await {
            error!(error = %e, "the market hype died: the rest goes on");
        }
    }))
}

/// Sums up the past tokens of the creators, in its own task. Always on: it only reads the database.
fn start_reputations(database: &Database, cancel: &CancellationToken) -> JoinHandle<()> {
    let store: MongoReputationStore = MongoReputationStore::new(database);
    let stop: CancellationToken = cancel.clone();
    let rounds: JoinHandle<()> = tokio::spawn(async move { run_reputations(store, &stop).await });
    // Watched by another task, so that a crash is logged when it happens and not at the stop.
    tokio::spawn(async move {
        if let Err(e) = rounds.await {
            error!(error = %e, "the creators' reputations died: the rest goes on");
        }
    })
}

/// Keeps the Helius webhook in line with the watched wallets, in its own task.
fn start_webhook_sync(
    database: &Database,
    settings: WebhookSettings,
    cancel: &CancellationToken,
) -> Result<JoinHandle<()>> {
    let wallets: MongoWatchedWallets = MongoWatchedWallets::new(database);
    let webhooks: HeliusWebhooks =
        HeliusWebhooks::new(HELIUS_WEBHOOKS_URL, settings.api_key, settings.auth_secret)
            .context("cannot create the HTTP client")?;
    let stop: CancellationToken = cancel.clone();
    let sync: JoinHandle<()> = tokio::spawn(async move {
        run_webhook_sync(wallets, webhooks, &settings.url, &stop).await;
    });
    // Watched by another task, so that a crash is logged when it happens and not at the stop.
    Ok(tokio::spawn(async move {
        if let Err(e) = sync.await {
            error!(error = %e, "the webhook sync died: the rest goes on");
        }
    }))
}

/// Starts the tweet verification in its own task: if it dies, the ingestion goes on.
fn start_tweets(
    database: &Database,
    settings: TweetSettings,
    cancel: &CancellationToken,
) -> Result<JoinHandle<()>> {
    let store = MongoTweetStore::new(database);
    let lookup = OembedClient::new(OEMBED_URL).context("cannot create the HTTP client")?;
    let accounts =
        IpfsClient::new(&settings.ipfs_gateway).context("cannot create the HTTP client")?;
    let stop: CancellationToken = cancel.clone();
    let checks: JoinHandle<()> = tokio::spawn(async move {
        run_tweet_verifications(store, lookup, accounts, settings.known_accounts, &stop).await;
    });
    // Watched by another task, so that a crash is logged when it happens and not at the stop.
    Ok(tokio::spawn(async move {
        if let Err(e) = checks.await {
            error!(error = %e, "the tweet verification died: tokens are still stored");
        }
    }))
}

/// Reads the X account every new token names, in its own task.
fn start_x_accounts(
    database: &Database,
    ipfs_gateway: &str,
    cancel: &CancellationToken,
) -> Result<JoinHandle<()>> {
    let store: MongoXAccountStore = MongoXAccountStore::new(database);
    let accounts: IpfsClient =
        IpfsClient::new(ipfs_gateway).context("cannot create the HTTP client")?;
    let stop: CancellationToken = cancel.clone();
    let rounds: JoinHandle<()> =
        tokio::spawn(async move { run_x_accounts(store, accounts, &stop).await });
    // Watched by another task, so that a crash is logged when it happens and not at the stop.
    Ok(tokio::spawn(async move {
        if let Err(e) = rounds.await {
            error!(error = %e, "the reading of the X accounts died: the rest goes on");
        }
    }))
}

/// Waits for an index the API may still be creating. `false`: stopped meanwhile. An index still
/// missing at the end of the wait is an error: refuse to run rather than risk duplicates.
async fn wait_for_index<F, Fut>(name: &str, exists: F, cancel: &CancellationToken) -> Result<bool>
where
    F: FnMut() -> Fut,
    Fut: Future<Output = Result<bool, mongodb::error::Error>>,
{
    let schedule: WaitSchedule = WaitSchedule::default();
    let what = format!("the unique index on `{name}`");
    let readiness: Readiness = wait_until_ready(&what, exists, schedule, cancel)
        .await
        .with_context(|| format!("cannot check {what}"))?;
    match readiness {
        Readiness::Ready => Ok(true),
        Readiness::Cancelled => {
            info!("stopped while waiting for {what}");
            Ok(false)
        }
        Readiness::GaveUp => anyhow::bail!(
            "{what} is still missing after {:?}: start memecoin-api (its syncIndexes creates it)",
            schedule.give_up_after
        ),
    }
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
