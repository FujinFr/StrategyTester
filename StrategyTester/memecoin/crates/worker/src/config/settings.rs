//! Worker configuration: read once from environment variables, validated at start-up.
//!
//! The worker refuses to start on a bad value (fail fast) instead of failing later in the
//! middle of an ingestion. Secrets never reach the logs: see [`Secret`].

use std::fmt;
use std::fs;
use std::io::ErrorKind;
use std::num::NonZeroU64;
use std::time::Duration;

use config::{Config, Environment};
use memecoin_core::{Handle, PaperConfig, ValidPaperConfig};
use mongodb::options::ConnectionString;
use serde::Deserialize;
use thiserror::Error;
use tokio_tungstenite::tungstenite::http::Uri;

/// Why the configuration is refused. The message names the variable, never its value.
#[derive(Debug, Error)]
pub enum SettingsError {
    #[error("cannot read the environment: {0}")]
    Source(#[from] config::ConfigError),
    #[error("{variable}: {reason}")]
    Invalid {
        variable: &'static str,
        reason: String,
    },
}

/// A value that must never be printed (connection strings carry passwords, websocket URLs can
/// carry an API key). `Debug` and `Display` show `***`; only `expose` gives the real text.
#[derive(Clone, Deserialize)]
#[serde(transparent)]
pub struct Secret(String);

impl Secret {
    pub fn new(value: impl Into<String>) -> Self {
        Self(value.into())
    }

    /// The real value: call it only where it is handed to the driver, never to a log.
    pub fn expose(&self) -> &str {
        &self.0
    }
}

impl fmt::Debug for Secret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Secret(***)")
    }
}

impl fmt::Display for Secret {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("***")
    }
}

/// The shape of the environment as the `config` crate reads it (names are the variable names
/// in lower case: `MONGODB_URI` → `mongodb_uri`). Defaults are set in [`Settings::from_env`].
#[derive(Debug, Deserialize)]
struct RawSettings {
    mongodb_uri: Secret,
    pumpportal_ws_url: Secret,
    reconnect_min_ms: u64,
    reconnect_max_ms: u64,
    idle_timeout_secs: u64,
    /// Absent (or empty) = curve snapshots off; the ingestion runs as before.
    helius_ws_url: Option<Secret>,
    snapshot_window_secs: u64,
    snapshot_degraded_window_secs: u64,
    snapshot_max_live: u64,
    snapshot_raw_days: u64,
    helius_monthly_credits: u64,
    helius_budget_percent: u64,
    analysis_enabled: bool,
    analysis_every_secs: u64,
    analysis_monthly_credits: u64,
    returns_monthly_credits: u64,
    paper_enabled: bool,
    paper_initial_capital_lamports: u64,
    tweet_lookup_provider: String,
    ipfs_gateway_url: String,
    /// Absent = [`DEFAULT_ACCOUNTS_FILE`], when there is one.
    known_x_accounts_file: Option<String>,
    helius_webhook_sync: bool,
    helius_api_key: Option<Secret>,
    helius_webhook_auth_secret: Option<Secret>,
    public_base_url: Option<String>,
    telegram_bot_token: Option<Secret>,
    telegram_chat_id: Option<String>,
}

/// Validated settings.
#[derive(Debug, Clone)]
pub struct Settings {
    pub mongodb_uri: Secret,
    /// Name of the database, taken from the path of the URI (`mongodb://host/memecoin`).
    pub mongodb_database: String,
    pub pumpportal_ws_url: Secret,
    /// Reconnection backoff: first wait and ceiling (jitter is added on top).
    pub reconnect_min: Duration,
    pub reconnect_max: Duration,
    /// No message for this long on the feed = dead connection (new tokens arrive constantly).
    pub idle_timeout: Duration,
    /// Curve snapshots (ADR-018); `None` when `HELIUS_WS_URL` is not set.
    pub snapshots: Option<SnapshotSettings>,
    /// Filters and score of the new tokens; `None` without the curve snapshots, or when
    /// `ANALYSIS_ENABLED` is `false`.
    pub analysis: Option<AnalysisSettings>,
    /// Paper trading (simulated positions only); `None` unless `PAPER_ENABLED` is `true`.
    pub paper: Option<PaperSettings>,
    /// Tweet verification; `None` when `TWEET_LOOKUP_PROVIDER` is `none`.
    pub tweets: Option<TweetSettings>,
    /// `None` unless `HELIUS_WEBHOOK_SYNC` is `true`: the worker then changes a webhook of the account.
    pub webhook: Option<WebhookSettings>,
    /// Messages to the operator; `None` without `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`.
    pub telegram: Option<TelegramSettings>,
}

/// Settings of the alerts: a bot, and the conversation it writes to.
#[derive(Debug, Clone)]
pub struct TelegramSettings {
    pub bot_token: Secret,
    /// A number (negative for a group), or the `@name` of a channel.
    pub chat_id: String,
}

/// Settings of the webhook that sends the transactions of the watched wallets to the API.
#[derive(Debug, Clone)]
pub struct WebhookSettings {
    pub api_key: Secret,
    /// Same variable as the API, which checks it on every delivery.
    pub auth_secret: Secret,
    /// The webhook route of the API, as Helius reaches it.
    pub url: String,
}

/// Settings of the analysis of the new tokens. It lasts as long as the curve is followed.
#[derive(Debug, Clone)]
pub struct AnalysisSettings {
    /// `HELIUS_WS_URL` over HTTP: same host, same API key.
    pub helius_http_url: Secret,
    /// Between two verdicts on the same token.
    pub every: Duration,
    /// Taken from `HELIUS_MONTHLY_CREDITS`, like the ones below; the curves keep the rest.
    pub monthly_credits: u64,
    /// For reading the price of the judged tokens again, up to one day later. `None` = not read.
    pub returns_monthly_credits: Option<NonZeroU64>,
}

/// Settings of the tweet verification. No key: X's oEmbed endpoint is public.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TweetSettings {
    /// Accounts the operator trusts; their imitations are reported.
    pub known_accounts: Vec<Handle>,
    /// `https://host/ipfs`, where the metadata of a token is read. Public gateways close: a setting.
    pub ipfs_gateway: String,
}

/// Settings of the paper trading.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PaperSettings {
    pub simulation: ValidPaperConfig,
    /// Base of the drawdown. Same variable as the API: give both the same value.
    pub initial_capital_lamports: NonZeroU64,
}

/// Settings of the curve-snapshot feed (Helius websocket, `accountSubscribe` per new token).
#[derive(Debug, Clone)]
pub struct SnapshotSettings {
    /// Carries the API key in its query string: a [`Secret`], only the host is ever logged.
    pub helius_ws_url: Secret,
    /// How long a new token's curve is followed. Default 190 s: a 3 min paper position and its
    /// two latencies (scalping the first minutes);
    /// up to 1 day for a paid tier, so it is a setting and not a constant.
    pub window: Duration,
    /// Shorter window used for new tokens while the credit meter is degraded.
    pub degraded_window: Duration,
    /// Most curves followed at once (Helius allows 1 000 subscriptions per connection).
    pub max_live: usize,
    /// Life of the detailed snapshots; one per minute is kept for good.
    pub raw_life: Duration,
    pub monthly_credits: u64,
    /// Share of the linear monthly allowance above which the meter degrades (1..=100).
    pub budget_percent: u8,
}

/// The route of the API (`helius.controller.ts`), after `PUBLIC_BASE_URL`.
const WEBHOOK_ROUTE: &str = "/api/memecoin/webhooks/helius";
/// The API refuses a shorter one (`env.ts`).
const MIN_AUTH_SECRET_CHARS: usize = 32;

const MAX_RAW_DAYS: u64 = 365;
/// Longest observation window accepted: one day (the paid tier's "token of the day").
const MAX_WINDOW_SECS: u64 = 24 * 60 * 60;
/// Age of the first verdict, in seconds. The filters ask for 60 s of life, and call 10 % more "close
/// to the limit".
pub const FIRST_VERDICT_SECS: u64 = 70;
/// Each verdict may read the chain, which is paid.
const MIN_ANALYSIS_EVERY_SECS: u64 = 10;
/// The variable naming the file of the trusted X accounts, and where it is otherwise: the worker is
/// started from `memecoin/`.
const ACCOUNTS_FILE: &str = "KNOWN_X_ACCOUNTS_FILE";
const DEFAULT_ACCOUNTS_FILE: &str = "config/known-x-accounts.txt";
/// Subscriptions per websocket connection allowed by Helius.
const MAX_SUBSCRIPTIONS: usize = 1_000;

impl Settings {
    /// Reads the process environment.
    pub fn from_env() -> Result<Self, SettingsError> {
        Self::from_environment(Environment::default())
    }

    /// Same, from any `Environment` source: tests inject a map instead of touching the real
    /// process environment (which is shared by every test thread).
    pub(crate) fn from_environment(env: Environment) -> Result<Self, SettingsError> {
        let raw: RawSettings = Config::builder()
            .set_default("pumpportal_ws_url", "wss://pumpportal.fun/api/data")?
            .set_default("reconnect_min_ms", 1_000_i64)?
            .set_default("reconnect_max_ms", 60_000_i64)?
            .set_default("idle_timeout_secs", 120_i64)?
            // 3 min, the longest a paper position is held, plus one latency (5 s) to buy and one to sell
            .set_default("snapshot_window_secs", 190_i64)?
            .set_default("snapshot_degraded_window_secs", 60_i64)?
            .set_default("snapshot_max_live", 900_i64)?
            .set_default("snapshot_raw_days", 7_i64)?
            .set_default("helius_monthly_credits", 1_000_000_i64)?
            .set_default("helius_budget_percent", 80_i64)?
            .set_default("analysis_enabled", true)?
            .set_default("analysis_every_secs", 60_i64)?
            .set_default("analysis_monthly_credits", 400_000_i64)?
            // one call every 30 s: about 90 000 a month
            .set_default("returns_monthly_credits", 100_000_i64)?
            .set_default("paper_enabled", false)?
            .set_default("paper_initial_capital_lamports", 10_000_000_000_i64)?
            .set_default("helius_webhook_sync", false)?
            .set_default("tweet_lookup_provider", "oembed")?
            // ipfs.io and dweb.link answer 429 to every program since 2026; Filebase allows 200 requests a minute
            .set_default("ipfs_gateway_url", "https://ipfs.filebase.io/ipfs")?
            .add_source(env)
            .build()?
            .try_deserialize()?;
        Self::validate(raw)
    }

    fn validate(raw: RawSettings) -> Result<Self, SettingsError> {
        let mongodb_database = database_name(raw.mongodb_uri.expose())?;
        check_ws_url("PUMPPORTAL_WS_URL", raw.pumpportal_ws_url.expose())?;
        if raw.reconnect_min_ms == 0 {
            return Err(invalid("RECONNECT_MIN_MS", "must be greater than zero"));
        }
        if raw.reconnect_max_ms < raw.reconnect_min_ms {
            return Err(invalid(
                "RECONNECT_MAX_MS",
                "must not be below RECONNECT_MIN_MS",
            ));
        }
        if raw.idle_timeout_secs == 0 {
            return Err(invalid("IDLE_TIMEOUT_SECS", "must be greater than zero"));
        }
        let snapshots = snapshot_settings(&raw)?;
        let analysis = analysis_settings(&raw, snapshots.as_ref())?;
        let paper = paper_settings(&raw, snapshots.as_ref())?;
        Ok(Self {
            tweets: tweet_settings(&raw)?,
            webhook: webhook_settings(&raw)?,
            telegram: telegram_settings(&raw)?,
            snapshots: snapshots.map(|snapshots| leave_credits_to(analysis.as_ref(), snapshots)),
            analysis,
            paper,
            mongodb_uri: raw.mongodb_uri,
            mongodb_database,
            pumpportal_ws_url: raw.pumpportal_ws_url,
            reconnect_min: Duration::from_millis(raw.reconnect_min_ms),
            reconnect_max: Duration::from_millis(raw.reconnect_max_ms),
            idle_timeout: Duration::from_secs(raw.idle_timeout_secs),
        })
    }
}

/// The URI must parse and name a database: the worker does not guess one.
/// The driver's error is NOT forwarded: it can quote the URI, password included.
fn database_name(uri: &str) -> Result<String, SettingsError> {
    let parsed = ConnectionString::parse(uri)
        .map_err(|_| invalid("MONGODB_URI", "not a valid MongoDB connection string"))?;
    match parsed.default_database {
        Some(name) if !name.is_empty() => Ok(name),
        _ => Err(invalid(
            "MONGODB_URI",
            "must name the database, e.g. mongodb://host:27017/memecoin",
        )),
    }
}

/// The snapshot block is range-checked only when `HELIUS_WS_URL` is set: without it, its values
/// are unused and the worker behaves exactly as before. (A non-numeric value still fails earlier,
/// when the environment is read: that is a typo worth stopping on.)
fn snapshot_settings(raw: &RawSettings) -> Result<Option<SnapshotSettings>, SettingsError> {
    let Some(url) = raw
        .helius_ws_url
        .as_ref()
        .filter(|url| !url.expose().is_empty())
    else {
        return Ok(None);
    };
    check_ws_url("HELIUS_WS_URL", url.expose())?;
    if !(1..=MAX_WINDOW_SECS).contains(&raw.snapshot_window_secs) {
        return Err(invalid(
            "SNAPSHOT_WINDOW_SECS",
            "must be between 1 and 86400 (one day)",
        ));
    }
    if !(1..=raw.snapshot_window_secs).contains(&raw.snapshot_degraded_window_secs) {
        return Err(invalid(
            "SNAPSHOT_DEGRADED_WINDOW_SECS",
            "must be between 1 and SNAPSHOT_WINDOW_SECS",
        ));
    }
    let max_live: usize = usize::try_from(raw.snapshot_max_live)
        .ok()
        .filter(|live| (1..=MAX_SUBSCRIPTIONS).contains(live))
        .ok_or_else(|| invalid("SNAPSHOT_MAX_LIVE", "must be between 1 and 1000"))?;
    if !(1..=MAX_RAW_DAYS).contains(&raw.snapshot_raw_days) {
        return Err(invalid("SNAPSHOT_RAW_DAYS", "must be between 1 and 365"));
    }
    if raw.helius_monthly_credits == 0 {
        return Err(invalid(
            "HELIUS_MONTHLY_CREDITS",
            "must be greater than zero",
        ));
    }
    let budget_percent: u8 = u8::try_from(raw.helius_budget_percent)
        .ok()
        .filter(|percent| (1..=100).contains(percent))
        .ok_or_else(|| invalid("HELIUS_BUDGET_PERCENT", "must be between 1 and 100"))?;
    Ok(Some(SnapshotSettings {
        helius_ws_url: url.clone(),
        window: Duration::from_secs(raw.snapshot_window_secs),
        degraded_window: Duration::from_secs(raw.snapshot_degraded_window_secs),
        max_live,
        raw_life: Duration::from_secs(raw.snapshot_raw_days * 24 * 60 * 60),
        monthly_credits: raw.helius_monthly_credits,
        budget_percent,
    }))
}

/// Checked only with the curve snapshots, like them.
fn analysis_settings(
    raw: &RawSettings,
    snapshots: Option<&SnapshotSettings>,
) -> Result<Option<AnalysisSettings>, SettingsError> {
    let Some(snapshots) = snapshots.filter(|_| raw.analysis_enabled) else {
        return Ok(None);
    };
    if snapshots.window.as_secs() < FIRST_VERDICT_SECS {
        return Err(invalid(
            "SNAPSHOT_WINDOW_SECS",
            "must be at least 70, the age of the first verdict (or set ANALYSIS_ENABLED=false)",
        ));
    }
    if !(MIN_ANALYSIS_EVERY_SECS..=MAX_WINDOW_SECS).contains(&raw.analysis_every_secs) {
        return Err(invalid(
            "ANALYSIS_EVERY_SECS",
            "must be between 10 and 86400 (one day)",
        ));
    }
    if !(1..snapshots.monthly_credits).contains(&raw.analysis_monthly_credits) {
        return Err(invalid(
            "ANALYSIS_MONTHLY_CREDITS",
            "must be at least 1 and below HELIUS_MONTHLY_CREDITS (or set ANALYSIS_ENABLED=false)",
        ));
    }
    let for_the_curves: u64 = snapshots.monthly_credits - raw.analysis_monthly_credits; // checked above
    if raw.returns_monthly_credits >= for_the_curves {
        return Err(invalid(
            "RETURNS_MONTHLY_CREDITS",
            "with ANALYSIS_MONTHLY_CREDITS, must stay below HELIUS_MONTHLY_CREDITS (0 = off)",
        ));
    }
    Ok(Some(AnalysisSettings {
        returns_monthly_credits: NonZeroU64::new(raw.returns_monthly_credits),
        helius_http_url: http_url(&snapshots.helius_ws_url),
        every: Duration::from_secs(raw.analysis_every_secs),
        monthly_credits: raw.analysis_monthly_credits,
    }))
}

/// `wss://` → `https://`, `ws://` → `http://`: Helius answers both at the same address.
fn http_url(ws_url: &Secret) -> Secret {
    Secret::new(ws_url.expose().replacen("ws", "http", 1))
}

fn leave_credits_to(
    analysis: Option<&AnalysisSettings>,
    snapshots: SnapshotSettings,
) -> SnapshotSettings {
    let spent_elsewhere: u64 = analysis.map_or(0, |analysis| {
        let on_returns: u64 = analysis.returns_monthly_credits.map_or(0, NonZeroU64::get);
        analysis.monthly_credits + on_returns
    });
    SnapshotSettings {
        monthly_credits: snapshots.monthly_credits - spent_elsewhere, // checked to be lower
        ..snapshots
    }
}

/// The core's defaults, with the longest holding time cut to what the snapshots cover: a curve is
/// followed for `SNAPSHOT_WINDOW_SECS` after its token appears, and a sale after that has no price.
/// The buy and the sale each come one latency after their decision. The shorter window used while the
/// credits run low is not taken into account: those positions may end without a price.
fn paper_settings(
    raw: &RawSettings,
    snapshots: Option<&SnapshotSettings>,
) -> Result<Option<PaperSettings>, SettingsError> {
    if !raw.paper_enabled {
        return Ok(None);
    }
    let snapshots: &SnapshotSettings = snapshots.ok_or_else(|| {
        invalid(
            "PAPER_ENABLED",
            "needs the curve snapshots: set HELIUS_WS_URL",
        )
    })?;
    let defaults = PaperConfig::default();
    let covered: u64 = snapshots
        .window
        .as_secs()
        .saturating_sub(2 * defaults.latency_secs);
    let config = PaperConfig {
        max_duration_secs: defaults.max_duration_secs.min(covered),
        ..defaults
    };
    let simulation: ValidPaperConfig = config.validate().map_err(|_| {
        invalid(
            "SNAPSHOT_WINDOW_SECS",
            "too short for paper trading: a position could not be bought and sold within it",
        )
    })?;
    // Above i64::MAX the `config` crate reads a number as a float, which rounds it.
    let initial_capital_lamports: NonZeroU64 = NonZeroU64::new(raw.paper_initial_capital_lamports)
        .filter(|capital| i64::try_from(capital.get()).is_ok())
        .ok_or_else(|| {
            invalid(
                "PAPER_INITIAL_CAPITAL_LAMPORTS",
                "must be between 1 and 9223372036854775807",
            )
        })?;
    Ok(Some(PaperSettings {
        simulation,
        initial_capital_lamports,
    }))
}

fn tweet_settings(raw: &RawSettings) -> Result<Option<TweetSettings>, SettingsError> {
    match raw.tweet_lookup_provider.as_str() {
        "none" => Ok(None),
        "oembed" => Ok(Some(TweetSettings {
            known_accounts: known_accounts(raw.known_x_accounts_file.as_deref())?,
            ipfs_gateway: ipfs_gateway(&raw.ipfs_gateway_url)?,
        })),
        _ => Err(invalid("TWEET_LOOKUP_PROVIDER", "must be oembed or none")),
    }
}

fn webhook_settings(raw: &RawSettings) -> Result<Option<WebhookSettings>, SettingsError> {
    if !raw.helius_webhook_sync {
        return Ok(None);
    }
    let api_key: &Secret = raw
        .helius_api_key
        .as_ref()
        .filter(|key| is_api_key(key.expose()))
        .ok_or_else(|| invalid("HELIUS_API_KEY", "needed by HELIUS_WEBHOOK_SYNC=true"))?;
    let auth_secret: &Secret = raw
        .helius_webhook_auth_secret
        .as_ref()
        .filter(|secret| secret.expose().len() >= MIN_AUTH_SECRET_CHARS)
        .ok_or_else(|| {
            invalid(
                "HELIUS_WEBHOOK_AUTH_SECRET",
                "needed by HELIUS_WEBHOOK_SYNC=true: the one of the API, 32 characters at least",
            )
        })?;
    let base: &str = raw.public_base_url.as_deref().unwrap_or_default();
    if !is_clean_https(base) {
        return Err(invalid(
            "PUBLIC_BASE_URL",
            "needed by HELIUS_WEBHOOK_SYNC=true: must look like https://host, without ? nor #",
        ));
    }
    Ok(Some(WebhookSettings {
        api_key: api_key.clone(),
        auth_secret: auth_secret.clone(),
        url: format!("{}{WEBHOOK_ROUTE}", base.trim_end_matches('/')),
    }))
}

/// Both values or none: with only one, the alerts would be silently off.
fn telegram_settings(raw: &RawSettings) -> Result<Option<TelegramSettings>, SettingsError> {
    let token: &str = raw.telegram_bot_token.as_ref().map_or("", Secret::expose);
    let chat_id: &str = raw.telegram_chat_id.as_deref().unwrap_or_default();
    if token.is_empty() && chat_id.is_empty() {
        return Ok(None);
    }
    if !is_bot_token(token) {
        return Err(invalid(
            "TELEGRAM_BOT_TOKEN",
            "must be the token given by @BotFather (digits:letters), with TELEGRAM_CHAT_ID",
        ));
    }
    if !is_chat_id(chat_id) {
        return Err(invalid(
            "TELEGRAM_CHAT_ID",
            "must be a number or the @name of a channel, with TELEGRAM_BOT_TOKEN",
        ));
    }
    Ok(Some(TelegramSettings {
        bot_token: Secret::new(token),
        chat_id: chat_id.to_owned(),
    }))
}

/// It goes into an address, like [`is_api_key`].
fn is_bot_token(token: &str) -> bool {
    token.split_once(':').is_some_and(|(bot, key)| {
        let is_key_byte = |b: u8| b.is_ascii_alphanumeric() || b == b'-' || b == b'_';
        let is_bot = !bot.is_empty() && bot.bytes().all(|b| b.is_ascii_digit());
        is_bot && !key.is_empty() && key.bytes().all(is_key_byte)
    })
}

fn is_chat_id(id: &str) -> bool {
    let is_name_byte = |b: u8| b.is_ascii_alphanumeric() || b == b'_';
    id.parse::<i64>().is_ok()
        || id
            .strip_prefix('@')
            .is_some_and(|name| !name.is_empty() && name.bytes().all(is_name_byte))
}

/// It goes into an address: nothing that would change that address.
fn is_api_key(key: &str) -> bool {
    !key.is_empty() && key.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
}

/// The accounts of the operator's file. Only the default file may be missing (a worker started from
/// another folder): a path somebody chose must lead somewhere.
fn known_accounts(chosen: Option<&str>) -> Result<Vec<Handle>, SettingsError> {
    let chosen: Option<&str> = chosen.filter(|path| !path.is_empty()); // `KNOWN_X_ACCOUNTS_FILE=`
    let path: &str = chosen.unwrap_or(DEFAULT_ACCOUNTS_FILE);
    match fs::read_to_string(path) {
        Ok(text) => accounts_in(path, &text),
        Err(e) if chosen.is_none() && e.kind() == ErrorKind::NotFound => Ok(Vec::new()),
        Err(e) => Err(invalid(ACCOUNTS_FILE, &format!("cannot read {path}: {e}"))),
    }
}

/// One account per line, `#` starts a comment. A misspelt name would silently protect nobody, so it
/// stops the start.
fn accounts_in(path: &str, text: &str) -> Result<Vec<Handle>, SettingsError> {
    let text: &str = text.trim_start_matches('\u{feff}'); // some editors start a file with it
    let names = text.lines().enumerate().filter_map(|(index, line)| {
        let name: &str = line.split('#').next().unwrap_or_default().trim();
        (!name.is_empty()).then_some((index + 1, name))
    });
    names
        .map(|(number, name)| {
            Handle::new(name).ok_or_else(|| {
                let expected = "one account name per line (letters, digits, _, 15 at most)";
                invalid(
                    ACCOUNTS_FILE,
                    &format!("{path}, line {number}: expected {expected}"),
                )
            })
        })
        .collect()
}

/// A CID is added at its end: no query, no fragment.
fn ipfs_gateway(url: &str) -> Result<String, SettingsError> {
    if is_clean_https(url) {
        Ok(url.to_owned())
    } else {
        Err(invalid(
            "IPFS_GATEWAY_URL",
            "must look like https://host/ipfs, without ? nor #",
        ))
    }
}

/// `https`, and something can be added at its end: no query, no fragment, no credentials.
fn is_clean_https(url: &str) -> bool {
    url.parse::<Uri>()
        .is_ok_and(|uri| uri.scheme_str() == Some("https") && !url.contains(['?', '#', '@']))
}

/// A websocket URL: `ws://` or `wss://` with a host. `variable` names it in the error.
fn check_ws_url(variable: &'static str, url: &str) -> Result<(), SettingsError> {
    let uri: Uri = url
        .parse()
        .map_err(|_| invalid(variable, "not a valid URL"))?;
    let scheme_ok = matches!(uri.scheme_str(), Some("ws" | "wss"));
    if !scheme_ok || uri.host().is_none() {
        return Err(invalid(
            variable,
            "must be a ws:// or wss:// URL with a host",
        ));
    }
    Ok(())
}

fn invalid(variable: &'static str, reason: &str) -> SettingsError {
    SettingsError::Invalid {
        variable,
        reason: reason.to_owned(),
    }
}

/// Host of a websocket URL, safe to log (no path, no query string, no credentials).
pub fn ws_host_for_logs(url: &Secret) -> String {
    url.expose()
        .parse::<Uri>()
        .ok()
        .and_then(|uri| uri.host().map(str::to_owned))
        .unwrap_or_else(|| "<unknown>".to_owned())
}

#[cfg(test)]
mod tests {
    use std::collections::HashMap;

    use super::*;

    fn env(pairs: &[(&str, &str)]) -> Environment {
        let map: HashMap<String, String> = pairs
            .iter()
            .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
            .collect();
        Environment::default().source(Some(map))
    }

    const GOOD_URI: &str = "mongodb://user:s3cret@localhost:27017/memecoin";

    #[test]
    fn the_trusted_accounts_are_read_one_per_line() {
        let text = "\u{feff}# KOL\r\nelonmusk\r\n\n  @pumpdotfun  # the platform\n#ansem\n007";
        assert_eq!(
            accounts_in("kol.txt", text).unwrap(),
            ["elonmusk", "pumpdotfun", "007"].map(|name| Handle::new(name).unwrap())
        );
        for misspelt in ["elon musk", "a, b", "sixteen_letters_", "é"] {
            let error: String = accounts_in("kol.txt", &format!("ok\n{misspelt}"))
                .unwrap_err()
                .to_string();
            assert!(error.contains("kol.txt, line 2"), "{error}");
        }
    }

    /// The file the operator edits: a name misspelt there fails here before it stops the worker.
    #[test]
    fn the_accounts_file_of_the_repository_is_valid() {
        let path = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../config/known-x-accounts.txt"
        );
        known_accounts(Some(path)).unwrap();
    }

    #[test]
    fn only_the_default_accounts_file_may_be_missing() {
        assert_eq!(known_accounts(None).unwrap(), []);
        assert_eq!(known_accounts(Some("")).unwrap(), []);
        let error: String = known_accounts(Some("no/such/file"))
            .unwrap_err()
            .to_string();
        assert!(error.contains("KNOWN_X_ACCOUNTS_FILE") && error.contains("no/such/file"));
    }

    #[test]
    fn tweets_are_looked_up_on_oembed_unless_told_otherwise() {
        let with = |pairs: &[(&str, &str)]| {
            let mut all = vec![("MONGODB_URI", "mongodb://localhost/memecoin")];
            all.extend_from_slice(pairs);
            Settings::from_environment(env(&all)).map(|settings| settings.tweets)
        };
        assert_eq!(with(&[]).unwrap().unwrap().known_accounts, []);
        assert_eq!(with(&[("TWEET_LOOKUP_PROVIDER", "none")]).unwrap(), None);
        assert!(with(&[("TWEET_LOOKUP_PROVIDER", "xai")]).is_err());
        assert!(with(&[("KNOWN_X_ACCOUNTS_FILE", "no/such/file")]).is_err());
        for gateway in [
            "http://x.io/ipfs",
            "x.io/ipfs",
            "https://x.io/ipfs?key=1",
            "https://user@x.io/ipfs",
            "",
        ] {
            assert!(with(&[("IPFS_GATEWAY_URL", gateway)]).is_err(), "{gateway}");
        }
    }

    #[test]
    fn defaults_apply_and_database_comes_from_the_uri() {
        let s = Settings::from_environment(env(&[("MONGODB_URI", GOOD_URI)])).unwrap();
        assert_eq!(s.mongodb_database, "memecoin");
        assert_eq!(
            s.pumpportal_ws_url.expose(),
            "wss://pumpportal.fun/api/data"
        );
        assert_eq!(s.reconnect_min, Duration::from_secs(1));
        assert_eq!(s.reconnect_max, Duration::from_secs(60));
    }

    #[test]
    fn explicit_values_override_the_defaults() {
        let s = Settings::from_environment(env(&[
            ("MONGODB_URI", GOOD_URI),
            ("PUMPPORTAL_WS_URL", "ws://127.0.0.1:9000/x"),
            ("RECONNECT_MIN_MS", "50"),
            ("RECONNECT_MAX_MS", "500"),
        ]))
        .unwrap();
        assert_eq!(s.reconnect_min, Duration::from_millis(50));
        assert_eq!(s.reconnect_max, Duration::from_millis(500));
    }

    #[test]
    fn refuses_to_start_on_a_bad_value() {
        let bad: &[&[(&str, &str)]] = &[
            &[],                                                 // URI missing
            &[("MONGODB_URI", "mongodb://localhost:27017")],     // no database
            &[("MONGODB_URI", "postgres://localhost/memecoin")], // wrong scheme
            &[
                ("MONGODB_URI", GOOD_URI),
                ("PUMPPORTAL_WS_URL", "https://x.y"),
            ],
            &[
                ("MONGODB_URI", GOOD_URI),
                ("PUMPPORTAL_WS_URL", "not a url"),
            ],
            &[("MONGODB_URI", GOOD_URI), ("RECONNECT_MIN_MS", "0")],
            &[
                ("MONGODB_URI", GOOD_URI),
                ("RECONNECT_MIN_MS", "100"),
                ("RECONNECT_MAX_MS", "10"),
            ],
            &[("MONGODB_URI", GOOD_URI), ("RECONNECT_MIN_MS", "abc")],
            &[("MONGODB_URI", GOOD_URI), ("IDLE_TIMEOUT_SECS", "0")],
        ];
        for pairs in bad {
            assert!(Settings::from_environment(env(pairs)).is_err(), "{pairs:?}");
        }
    }

    const HELIUS: &str = "wss://mainnet.helius-rpc.com/?api-key=HELIUSKEY";

    fn paper(pairs: &[(&str, &str)]) -> Result<Option<PaperSettings>, SettingsError> {
        let pairs = [&[("MONGODB_URI", GOOD_URI)], pairs].concat();
        Settings::from_environment(env(&pairs)).map(|settings| settings.paper)
    }

    #[test]
    fn paper_trading_is_off_unless_asked_for() {
        assert_eq!(paper(&[("HELIUS_WS_URL", HELIUS)]).unwrap(), None);
        let off = [("HELIUS_WS_URL", HELIUS), ("PAPER_ENABLED", "false")];
        assert_eq!(paper(&off).unwrap(), None);
    }

    #[test]
    fn a_paper_position_is_sold_before_its_curve_stops_being_followed() {
        for (window, expected) in [("120", 110), ("11", 1), ("86400", 180)] {
            let config = paper(&[
                ("HELIUS_WS_URL", HELIUS),
                ("PAPER_ENABLED", "true"),
                ("ANALYSIS_ENABLED", "false"),
                ("SNAPSHOT_WINDOW_SECS", window),
                ("SNAPSHOT_DEGRADED_WINDOW_SECS", "10"),
            ]);
            assert_eq!(
                config.unwrap().unwrap().simulation.max_duration_secs,
                expected
            );
        }
    }

    #[test]
    fn the_default_window_covers_the_longest_paper_position() {
        let config = paper(&[("HELIUS_WS_URL", HELIUS), ("PAPER_ENABLED", "true")]);
        let longest = PaperConfig::default().max_duration_secs;
        assert_eq!(
            config.unwrap().unwrap().simulation.max_duration_secs,
            longest
        );
    }

    #[test]
    fn the_initial_capital_is_exact_or_refused() {
        let capital = |value: &str| {
            paper(&[
                ("HELIUS_WS_URL", HELIUS),
                ("PAPER_ENABLED", "true"),
                ("PAPER_INITIAL_CAPITAL_LAMPORTS", value),
            ])
            .map(|paper| paper.unwrap().initial_capital_lamports.get())
        };
        assert_eq!(capital("9007199254740993").unwrap(), 9_007_199_254_740_993);
        for bad in ["0", "18446744073709551615", "-1", "ten"] {
            assert!(capital(bad).is_err(), "{bad}");
        }
        let default = paper(&[("HELIUS_WS_URL", HELIUS), ("PAPER_ENABLED", "true")]);
        let default: PaperSettings = default.unwrap().unwrap();
        assert_eq!(default.initial_capital_lamports.get(), 10_000_000_000);
    }

    #[test]
    fn paper_trading_needs_the_snapshots_and_a_long_enough_window() {
        let without_helius = paper(&[("PAPER_ENABLED", "true")]).unwrap_err();
        assert!(without_helius.to_string().contains("PAPER_ENABLED"));
        let too_short = paper(&[
            ("HELIUS_WS_URL", HELIUS),
            ("PAPER_ENABLED", "true"),
            ("SNAPSHOT_WINDOW_SECS", "10"),
            ("SNAPSHOT_DEGRADED_WINDOW_SECS", "10"),
        ]);
        let message = too_short.unwrap_err().to_string();
        assert!(message.contains("SNAPSHOT_WINDOW_SECS"), "{message}");
    }

    #[test]
    fn snapshots_are_off_without_a_helius_url() {
        let s = Settings::from_environment(env(&[("MONGODB_URI", GOOD_URI)])).unwrap();
        assert!(s.snapshots.is_none());
        let empty =
            Settings::from_environment(env(&[("MONGODB_URI", GOOD_URI), ("HELIUS_WS_URL", "")]))
                .unwrap();
        assert!(empty.snapshots.is_none());
    }

    #[test]
    fn snapshot_defaults_cover_a_position_then_one_minute_under_budget_pressure() {
        let s = Settings::from_environment(env(&[
            ("MONGODB_URI", GOOD_URI),
            ("HELIUS_WS_URL", HELIUS),
        ]))
        .unwrap();
        let snap = s.snapshots.unwrap();
        assert_eq!(snap.window, Duration::from_secs(190));
        assert_eq!(snap.degraded_window, Duration::from_secs(60));
        assert_eq!(snap.max_live, 900);
        assert_eq!(snap.raw_life, Duration::from_secs(604_800));
        assert_eq!(snap.monthly_credits, 500_000, "the analysis has the rest");
        assert_eq!(snap.budget_percent, 80);
    }

    fn analysis(pairs: &[(&str, &str)]) -> Result<Settings, SettingsError> {
        let mut all = vec![
            ("MONGODB_URI", "mongodb://localhost/memecoin"),
            ("HELIUS_WS_URL", "wss://ws.example/?api-key=KEY"),
        ];
        all.extend_from_slice(pairs);
        Settings::from_environment(env(&all))
    }

    #[test]
    fn the_analysis_takes_its_credits_from_the_curves() {
        let settings = analysis(&[]).unwrap();
        let found = settings.analysis.unwrap();
        assert_eq!(
            found.helius_http_url.expose(),
            "https://ws.example/?api-key=KEY"
        );
        assert_eq!(found.every, Duration::from_secs(60));
        assert_eq!(found.monthly_credits, 400_000);
        assert_eq!(found.returns_monthly_credits, NonZeroU64::new(100_000));
        assert_eq!(settings.snapshots.unwrap().monthly_credits, 500_000);
        let without_returns = analysis(&[("RETURNS_MONTHLY_CREDITS", "0")]).unwrap();
        assert_eq!(
            without_returns.analysis.unwrap().returns_monthly_credits,
            None
        );
        assert_eq!(without_returns.snapshots.unwrap().monthly_credits, 600_000);
        let off = analysis(&[("ANALYSIS_ENABLED", "false")]).unwrap();
        assert!(off.analysis.is_none());
        assert_eq!(off.snapshots.unwrap().monthly_credits, 1_000_000);
    }

    #[test]
    fn refuses_a_bad_analysis_value_and_names_the_variable() {
        for (variable, value) in [
            ("ANALYSIS_EVERY_SECS", "9"),
            ("ANALYSIS_EVERY_SECS", "86401"),
            ("ANALYSIS_MONTHLY_CREDITS", "0"),
            ("ANALYSIS_MONTHLY_CREDITS", "1000000"),
            ("RETURNS_MONTHLY_CREDITS", "600000"),
        ] {
            let error = analysis(&[(variable, value)]).unwrap_err().to_string();
            assert!(error.starts_with(variable), "{error}");
        }
    }

    #[test]
    fn a_window_that_ends_before_the_first_verdict_is_refused() {
        let window = |secs: &str| analysis(&[("SNAPSHOT_WINDOW_SECS", secs)]);
        let error = window("69").unwrap_err().to_string();
        assert!(error.starts_with("SNAPSHOT_WINDOW_SECS"), "{error}");
        assert!(window("70").is_ok());
    }

    #[test]
    fn a_one_day_window_is_accepted_for_the_paid_tier() {
        let s = Settings::from_environment(env(&[
            ("MONGODB_URI", GOOD_URI),
            ("HELIUS_WS_URL", HELIUS),
            ("SNAPSHOT_WINDOW_SECS", "86400"),
            ("SNAPSHOT_DEGRADED_WINDOW_SECS", "3600"),
        ]))
        .unwrap();
        assert_eq!(s.snapshots.unwrap().window, Duration::from_secs(86_400));
    }

    #[test]
    fn refuses_a_bad_snapshot_value_and_names_the_variable() {
        let cases: &[(&str, &str, &str)] = &[
            (
                "HELIUS_WS_URL",
                "https://mainnet.helius-rpc.com",
                "HELIUS_WS_URL",
            ),
            ("SNAPSHOT_WINDOW_SECS", "0", "SNAPSHOT_WINDOW_SECS"),
            ("SNAPSHOT_WINDOW_SECS", "86401", "SNAPSHOT_WINDOW_SECS"),
            (
                "SNAPSHOT_DEGRADED_WINDOW_SECS",
                "0",
                "SNAPSHOT_DEGRADED_WINDOW_SECS",
            ),
            (
                "SNAPSHOT_DEGRADED_WINDOW_SECS",
                "191",
                "SNAPSHOT_DEGRADED_WINDOW_SECS",
            ),
            ("SNAPSHOT_MAX_LIVE", "0", "SNAPSHOT_MAX_LIVE"),
            ("SNAPSHOT_MAX_LIVE", "1001", "SNAPSHOT_MAX_LIVE"),
            ("SNAPSHOT_RAW_DAYS", "0", "SNAPSHOT_RAW_DAYS"),
            ("SNAPSHOT_RAW_DAYS", "366", "SNAPSHOT_RAW_DAYS"),
            ("HELIUS_MONTHLY_CREDITS", "0", "HELIUS_MONTHLY_CREDITS"),
            ("HELIUS_BUDGET_PERCENT", "0", "HELIUS_BUDGET_PERCENT"),
            ("HELIUS_BUDGET_PERCENT", "101", "HELIUS_BUDGET_PERCENT"),
            ("HELIUS_BUDGET_PERCENT", "300", "HELIUS_BUDGET_PERCENT"),
        ];
        for (key, value, named) in cases {
            let mut pairs = vec![("MONGODB_URI", GOOD_URI), ("HELIUS_WS_URL", HELIUS)];
            pairs.retain(|(k, _)| k != key);
            pairs.push((key, value));
            let err = Settings::from_environment(env(&pairs)).unwrap_err();
            assert!(err.to_string().starts_with(named), "{key}={value}: {err}");
            assert!(!err.to_string().contains("HELIUSKEY"), "{err}");
        }
    }

    #[test]
    fn snapshot_bounds_are_inclusive() {
        let s = Settings::from_environment(env(&[
            ("MONGODB_URI", GOOD_URI),
            ("HELIUS_WS_URL", HELIUS),
            ("ANALYSIS_ENABLED", "false"),
            ("SNAPSHOT_WINDOW_SECS", "1"),
            ("SNAPSHOT_DEGRADED_WINDOW_SECS", "1"),
            ("SNAPSHOT_MAX_LIVE", "1000"),
            ("HELIUS_BUDGET_PERCENT", "100"),
        ]))
        .unwrap();
        let snap = s.snapshots.unwrap();
        assert_eq!(snap.window, snap.degraded_window);
        assert_eq!(snap.max_live, 1_000);
        assert_eq!(snap.budget_percent, 100);
        let one = Settings::from_environment(env(&[
            ("MONGODB_URI", GOOD_URI),
            ("HELIUS_WS_URL", HELIUS),
            ("SNAPSHOT_MAX_LIVE", "1"),
            ("HELIUS_BUDGET_PERCENT", "1"),
        ]))
        .unwrap();
        assert_eq!(one.snapshots.unwrap().max_live, 1);
    }

    #[test]
    fn snapshot_values_are_ignored_while_snapshots_are_off() {
        // A bad snapshot value must not stop a worker that does not use snapshots.
        let s = Settings::from_environment(env(&[
            ("MONGODB_URI", GOOD_URI),
            ("SNAPSHOT_WINDOW_SECS", "0"),
        ]));
        assert!(s.unwrap().snapshots.is_none());
    }

    #[test]
    fn the_webhook_sync_is_off_by_default_and_needs_its_three_values() {
        let secret = "s".repeat(32);
        let complete = [
            ("MONGODB_URI", GOOD_URI),
            ("HELIUS_API_KEY", "HELIUSKEY-1"),
            ("HELIUS_WEBHOOK_AUTH_SECRET", secret.as_str()),
            ("PUBLIC_BASE_URL", "https://me.example/"),
        ];
        let off = Settings::from_environment(env(&complete)).unwrap();
        assert!(off.webhook.is_none());

        let mut on = complete.to_vec();
        on.push(("HELIUS_WEBHOOK_SYNC", "true"));
        let found = Settings::from_environment(env(&on)).unwrap();
        let shown = format!("{found:?}");
        assert!(
            !shown.contains("HELIUSKEY") && !shown.contains(&secret),
            "{shown}"
        );
        let url = found.webhook.unwrap().url;
        assert_eq!(url, "https://me.example/api/memecoin/webhooks/helius");

        for (variable, wrong) in [
            ("HELIUS_API_KEY", ""),
            ("HELIUS_API_KEY", "a&b"),
            ("HELIUS_WEBHOOK_AUTH_SECRET", "short"),
            ("PUBLIC_BASE_URL", ""),
            ("PUBLIC_BASE_URL", "http://me.example"),
            ("PUBLIC_BASE_URL", "https://me.example?x=1"),
        ] {
            let mut pairs = on.clone();
            pairs.retain(|(name, _)| *name != variable);
            pairs.push((variable, wrong));
            let refused = Settings::from_environment(env(&pairs)).unwrap_err();
            assert!(refused.to_string().starts_with(variable), "{refused}");
        }
    }

    #[test]
    fn the_alerts_need_both_their_values_and_never_show_the_token() {
        const TOKEN: &str = "123456:AbC-d_9";
        let with = |token: &str, chat: &str| {
            Settings::from_environment(env(&[
                ("MONGODB_URI", GOOD_URI),
                ("TELEGRAM_BOT_TOKEN", token),
                ("TELEGRAM_CHAT_ID", chat),
            ]))
        };
        assert!(with("", "").unwrap().telegram.is_none());
        for chat in ["42", "-1001234567890", "@my_channel"] {
            let found = with(TOKEN, chat).unwrap();
            assert!(!format!("{found:?}").contains("AbC"));
            assert_eq!(found.telegram.unwrap().chat_id, chat);
        }
        for token in ["", "123456", "123456:", ":AbC", "1:a/b", "1:a?b", "x:AbC"] {
            let refused = with(token, "42").unwrap_err().to_string();
            assert!(refused.starts_with("TELEGRAM_BOT_TOKEN"), "{refused}");
        }
        for chat in ["", "name", "@", "@a b", "4.2"] {
            let refused = with(TOKEN, chat).unwrap_err().to_string();
            assert!(refused.starts_with("TELEGRAM_CHAT_ID"), "{refused}");
            assert!(!refused.contains("AbC"));
        }
    }

    #[test]
    fn the_helius_key_never_appears_in_debug() {
        let s = Settings::from_environment(env(&[
            ("MONGODB_URI", GOOD_URI),
            ("HELIUS_WS_URL", HELIUS),
        ]))
        .unwrap();
        let snap = s.snapshots.as_ref().unwrap();
        let shown = format!("{s:?} {}", snap.helius_ws_url);
        assert!(!shown.contains("HELIUSKEY"), "{shown}");
        assert_eq!(
            ws_host_for_logs(&snap.helius_ws_url),
            "mainnet.helius-rpc.com"
        );
    }

    #[test]
    fn secrets_never_appear_in_debug_or_errors() {
        let s = Settings::from_environment(env(&[
            ("MONGODB_URI", GOOD_URI),
            (
                "PUMPPORTAL_WS_URL",
                "wss://example.org/api?api-key=TOPSECRET",
            ),
        ]))
        .unwrap();
        let shown = format!("{s:?} {} {}", s.mongodb_uri, s.pumpportal_ws_url);
        assert!(
            !shown.contains("s3cret") && !shown.contains("TOPSECRET"),
            "{shown}"
        );
        assert_eq!(ws_host_for_logs(&s.pumpportal_ws_url), "example.org");

        let err = Settings::from_environment(env(&[(
            "MONGODB_URI",
            "mongodb://user:s3cret@localhost:27017",
        )]))
        .unwrap_err();
        assert!(!err.to_string().contains("s3cret"), "{err}");
    }
}
