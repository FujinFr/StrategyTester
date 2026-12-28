//! What every websocket handler shares: how a connection is opened (bounded in size and in time,
//! cancellable), how it is closed, and how a session ends.
//!
//! ```text
//!  connect(url, max message size, cancel) ─► Ok(Socket)
//!        │                                   Err(Cancelled | Failed("connect: …"))
//!  read(one item of the stream) ───────────► Ok(Text | Other)  Err(Closed | Failed("read: …"))
//!  close_politely(socket)                    a Close frame, never waited on for long
//! ```

use std::time::Duration;

use tokio::net::TcpStream;
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::protocol::WebSocketConfig;
use tokio_tungstenite::tungstenite::{Error as SocketError, Message, Utf8Bytes};
use tokio_tungstenite::{MaybeTlsStream, WebSocketStream, connect_async_with_config};
use tokio_util::sync::CancellationToken;
use tracing::warn;

use crate::config::Secret;

/// An open websocket, TLS or not.
pub(super) type Socket = WebSocketStream<MaybeTlsStream<TcpStream>>;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const CLOSE_TIMEOUT: Duration = Duration::from_secs(2);

/// How a session ended (the reason is a plain string: it is only logged).
#[derive(Debug)]
pub(super) enum SessionEnd {
    Cancelled,
    Closed,
    Failed(String),
}

impl SessionEnd {
    /// Short reason for the log line.
    pub(super) fn reason(&self) -> &str {
        match self {
            SessionEnd::Cancelled => "cancelled",
            SessionEnd::Closed => "closed by the server",
            SessionEnd::Failed(why) => why,
        }
    }
}

/// Opens the connection. `Err` is the end of the session: `Cancelled` when the token fired first,
/// `Failed` when the connection could not be made in time. The URL is a secret and never part of
/// the reason: the library's errors name the host or the cause, not the query string.
pub(super) async fn connect(
    url: &Secret,
    max_message_bytes: usize,
    cancel: &CancellationToken,
) -> Result<Socket, SessionEnd> {
    let connecting = timeout(
        CONNECT_TIMEOUT,
        connect_async_with_config(url.expose(), Some(socket_limits(max_message_bytes)), false),
    );
    tokio::select! {
        () = cancel.cancelled() => Err(SessionEnd::Cancelled),
        result = connecting => match result {
            Ok(Ok((ws, _response))) => Ok(ws),
            Ok(Err(e)) => Err(SessionEnd::Failed(format!("connect: {e}"))),
            Err(_) => Err(SessionEnd::Failed("connect: timeout".to_owned())),
        },
    }
}

/// What one read brought, when the connection is still up.
#[derive(Debug, PartialEq, Eq)]
pub(super) enum Received {
    Text(Utf8Bytes),
    /// Nothing to parse: a ping or a pong (the library answers pings), or a binary message, which
    /// neither feed sends (logged).
    Other,
}

/// Sorts one item of the websocket stream; `Err` is the end of the session.
pub(super) fn read(item: Option<Result<Message, SocketError>>) -> Result<Received, SessionEnd> {
    match item {
        None | Some(Ok(Message::Close(_))) => Err(SessionEnd::Closed),
        Some(Err(e)) => Err(SessionEnd::Failed(format!("read: {e}"))),
        Some(Ok(Message::Text(text))) => Ok(Received::Text(text)),
        Some(Ok(Message::Binary(bytes))) => {
            warn!(len = bytes.len(), "ignoring an unexpected binary message");
            Ok(Received::Other)
        }
        Some(Ok(_)) => Ok(Received::Other),
    }
}

/// Says goodbye (a Close frame) but never waits long for the answer.
pub(super) async fn close_politely(ws: &mut Socket) {
    let _ = timeout(CLOSE_TIMEOUT, ws.close(None)).await;
}

/// Longest websocket message read: the library's default is 64 MiB, far too generous for a feed
/// whose messages are a few hundred bytes.
fn socket_limits(max_message_bytes: usize) -> WebSocketConfig {
    WebSocketConfig::default()
        .max_message_size(Some(max_message_bytes))
        .max_frame_size(Some(max_message_bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_text_message_is_handed_over() {
        let text = read(Some(Ok(Message::text("hello")))).unwrap();
        assert_eq!(text, Received::Text("hello".into()));
        for other in [
            Message::Ping("p".into()),
            Message::Pong("p".into()),
            Message::binary(vec![1, 2]),
        ] {
            assert_eq!(read(Some(Ok(other))).unwrap(), Received::Other);
        }
    }

    #[test]
    fn a_close_an_end_of_stream_and_an_error_end_the_session() {
        assert!(matches!(
            read(Some(Ok(Message::Close(None)))),
            Err(SessionEnd::Closed)
        ));
        assert!(matches!(read(None), Err(SessionEnd::Closed)));
        assert!(matches!(
            read(Some(Err(SocketError::ConnectionClosed))),
            Err(SessionEnd::Failed(why)) if why.starts_with("read:")
        ));
    }
}
