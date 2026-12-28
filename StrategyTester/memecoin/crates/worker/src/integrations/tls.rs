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
    use rustls::crypto::CryptoProvider;

    #[test]
    fn a_default_provider_is_chosen_and_choosing_twice_is_harmless() {
        choose_tls_provider();
        choose_tls_provider();
        // the default the websocket library asks for: without it, the first `wss://` connection panics
        assert!(CryptoProvider::get_default().is_some());
    }
}
