//! Worker configuration: read once from environment variables, validated at start-up.
//!
//! The worker refuses to start on a bad value (fail fast) instead of failing later in the
//! middle of an ingestion. Secrets never reach the logs: see [`Secret`].

use std::fmt;
use std::time::Duration;

use config::{Config, Environment};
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
}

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
            .add_source(env.try_parsing(true))
            .build()?
            .try_deserialize()?;
        Self::validate(raw)
    }

    fn validate(raw: RawSettings) -> Result<Self, SettingsError> {
        let mongodb_database = database_name(raw.mongodb_uri.expose())?;
        check_ws_url(raw.pumpportal_ws_url.expose())?;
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
        Ok(Self {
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

/// A websocket URL: `ws://` or `wss://` with a host.
fn check_ws_url(url: &str) -> Result<(), SettingsError> {
    let uri: Uri = url
        .parse()
        .map_err(|_| invalid("PUMPPORTAL_WS_URL", "not a valid URL"))?;
    let scheme_ok = matches!(uri.scheme_str(), Some("ws" | "wss"));
    if !scheme_ok || uri.host().is_none() {
        return Err(invalid(
            "PUMPPORTAL_WS_URL",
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
