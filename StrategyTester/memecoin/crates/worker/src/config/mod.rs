//! Settings: environment variables read once and validated at start-up (the worker refuses to
//! start on a bad value). Secrets are wrapped in [`Secret`] so they never reach a log.
//!
//! ```text
//!  environment ──► Settings::from_env ──► Settings ──► main wires handlers / repositories
//!  (MONGODB_URI, PUMPPORTAL_WS_URL,       (Secret URLs,          (no default lives anywhere else)
//!   HELIUS_WS_URL, SNAPSHOT_*, …)          SnapshotSettings)
//! ```
mod logging;
mod settings;

pub use logging::without_secrets;
pub use settings::{
    AnalysisSettings, FIRST_VERDICT_SECS, PaperSettings, Secret, Settings, SettingsError,
    SnapshotSettings, TelegramSettings, TweetSettings, WebhookSettings, ws_host_for_logs,
};
