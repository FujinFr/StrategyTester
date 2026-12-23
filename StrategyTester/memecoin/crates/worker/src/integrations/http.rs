//! What every HTTP lookup shares: short, small, and never sent elsewhere by a redirect.

use std::time::Duration;

use reqwest::redirect::Policy;
use reqwest::{Client, Response};

const TIMEOUT: Duration = Duration::from_secs(10);
/// Most answers are about 1 kB: a longer body is not one, and is not read.
const MAX_BODY_BYTES: usize = 64 * 1024;

pub fn client() -> Result<Client, reqwest::Error> {
    Client::builder()
        .timeout(TIMEOUT)
        .redirect(Policy::none())
        .build()
}

/// The body, `None` when it is too long or not UTF-8. Read piece by piece: a length announced by the server proves nothing.
pub async fn read_body(response: Response) -> Result<Option<String>, reqwest::Error> {
    read_body_up_to(response, MAX_BODY_BYTES).await
}

/// The same, for a service whose answers are known to be longer.
pub async fn read_body_up_to(
    mut response: Response,
    max_bytes: usize,
) -> Result<Option<String>, reqwest::Error> {
    let mut body: Vec<u8> = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        if body.len() + chunk.len() > max_bytes {
            return Ok(None);
        }
        body.extend_from_slice(&chunk);
    }
    Ok(String::from_utf8(body).ok())
}
