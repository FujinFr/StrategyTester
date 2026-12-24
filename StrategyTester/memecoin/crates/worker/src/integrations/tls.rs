//! The cryptography behind every TLS connection of the worker.

use rustls::crypto::aws_lc_rs;

/// To call before the first connection. Two libraries bring two providers (`mongodb`: aws-lc, `reqwest`:
/// ring): rustls then refuses to choose, and the first `wss://` connection panics.
pub fn choose_tls_provider() {
    let _ = aws_lc_rs::default_provider().install_default(); // an error = already chosen
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_tls_client_can_be_built() {
        choose_tls_provider();
        choose_tls_provider();
        // panics without a provider, as the websocket library does
        let _ = rustls::ClientConfig::builder();
    }
}
