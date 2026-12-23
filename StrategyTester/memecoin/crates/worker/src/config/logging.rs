//! What the process is allowed to log.

use tracing_subscriber::EnvFilter;

/// The websocket library logs the whole handshake request at `trace`, query string included: that
/// is where the Helius API key is. Its lines come through the `log` bridge of `tracing`.
const HANDSHAKE_WITHOUT_REQUEST: &str = "tungstenite::handshake::client=info";

/// The operator's filter, minus what would print a secret whatever level was asked for.
pub fn without_secrets(filter: EnvFilter) -> EnvFilter {
    filter.add_directive(
        HANDSHAKE_WITHOUT_REQUEST
            .parse()
            .expect("a constant, checked by the tests"),
    )
}
