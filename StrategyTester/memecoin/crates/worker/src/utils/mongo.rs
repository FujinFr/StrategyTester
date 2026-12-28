//! Reading MongoDB driver errors, shared by every repository.

use chrono::{DateTime, Utc};
use mongodb::bson;
use mongodb::error::{ErrorKind, RETRYABLE_WRITE_ERROR, WriteFailure};

/// MongoDB's "duplicate key" error code.
pub(crate) const DUPLICATE_KEY: i32 = 11_000;

/// Write-error codes that mean "this node cannot take the write right now" — a primary stepping
/// down (failover), a node shutting down or recovering, an operation cut by its time limit — not
/// "this document is wrong". The driver keeps these lists private (`RECOVERING_CODES`,
/// `NOTWRITABLEPRIMARY_CODES` in `mongodb::error`, SDAM spec), hence the copy; plus the network
/// and time-limit codes of the retryable-writes spec, and `MaxTimeMSExpired` (50).
const NODE_UNAVAILABLE_CODES: [i32; 14] = [
    11_600, // InterruptedAtShutdown
    11_602, // InterruptedDueToReplStateChange
    13_436, // NotPrimaryOrSecondary
    189,    // PrimarySteppedDown
    91,     // ShutdownInProgress
    10_107, // NotWritablePrimary
    13_435, // NotPrimaryNoSecondaryOk
    10_058, // LegacyNotPrimary
    6,      // HostUnreachable
    7,      // HostNotFound
    89,     // NetworkTimeout
    9_001,  // SocketException
    262,    // ExceededTimeLimit
    50,     // MaxTimeMSExpired
];

/// Command-error codes that mean "this document is wrong". `findAndModify` reports a refused document
/// as a command error, not a write error. A closed list: other command errors (authentication,
/// failover, time limit…) say nothing about the document.
const REFUSED_DOCUMENT_CODES: [i32; 4] = [
    2,      // BadValue
    121,    // DocumentValidationFailure
    10_334, // BSONObjectTooLarge
    17_419, // document too large after the update
];

/// Cut to the millisecond, as BSON keeps it.
pub(crate) fn date(at: DateTime<Utc>) -> bson::DateTime {
    bson::DateTime::from_millis(at.timestamp_millis())
}

/// `true` when a write failed because a unique index already holds the key (code 11000).
pub(crate) fn is_duplicate_key(error: &mongodb::error::Error) -> bool {
    matches!(
        error.kind.as_ref(),
        ErrorKind::Write(WriteFailure::WriteError(failure)) if failure.code == DUPLICATE_KEY
    )
}

/// The server refused this document (validator, too large, bad field) or the driver could not
/// encode it: the same document would fail again, and the database is fine. A write error caused
/// by an unavailable node (labelled `RetryableWriteError`, or one of [`NODE_UNAVAILABLE_CODES`])
/// is not a refusal. The label branch has no unit test: the driver keeps `add_label` private, so a
/// test cannot build a labelled error. Anything else (network, server selection, pool, timeout…) is
/// read as the database failing.
pub(crate) fn is_rejection_of_this_document(error: &mongodb::error::Error) -> bool {
    match error.kind.as_ref() {
        ErrorKind::Write(WriteFailure::WriteError(write_error)) => {
            !error.contains_label(RETRYABLE_WRITE_ERROR)
                && !is_node_unavailable_code(write_error.code)
        }
        ErrorKind::Command(command) => REFUSED_DOCUMENT_CODES.contains(&command.code),
        ErrorKind::InvalidArgument { .. } | ErrorKind::BsonSerialization(_) => true,
        _ => false,
    }
}

fn is_node_unavailable_code(code: i32) -> bool {
    NODE_UNAVAILABLE_CODES.contains(&code)
}

#[cfg(test)]
mod tests {
    use mongodb::bson::doc;
    use mongodb::error::{CommandError, Error, WriteError};

    use super::*;

    /// A write error as the server would send it (`WriteError` is `#[non_exhaustive]`: built by
    /// deserialisation, like the driver does).
    fn write_error(code: i32) -> Error {
        let write_error: WriteError =
            bson::from_document(doc! { "code": code, "errmsg": "test" }).unwrap();
        Error::from(ErrorKind::Write(WriteFailure::WriteError(write_error)))
    }

    /// The same for a failed command, such as `findAndModify`.
    fn command_error(code: i32) -> Error {
        let command_error: CommandError =
            bson::from_document(doc! { "code": code, "codeName": "test", "errmsg": "test" })
                .unwrap();
        Error::from(ErrorKind::Command(command_error))
    }

    #[test]
    fn a_command_error_is_a_refusal_only_when_the_document_is_wrong() {
        for code in [2, 121, 10_334, 17_419] {
            assert!(
                is_rejection_of_this_document(&command_error(code)),
                "code {code}"
            );
        }
        // 13 Unauthorized, 18 AuthenticationFailed, 11000: a racing upsert, a retry finds the document.
        for code in [13, 18, 189, 50, DUPLICATE_KEY] {
            assert!(
                !is_rejection_of_this_document(&command_error(code)),
                "code {code}"
            );
        }
    }

    #[test]
    fn a_duplicate_key_is_recognised() {
        assert!(is_duplicate_key(&write_error(DUPLICATE_KEY)));
        assert!(!is_duplicate_key(&write_error(189)));
    }

    #[test]
    fn a_node_unavailable_write_error_is_transient_not_a_refusal() {
        for code in [189, 10_107, 11_602, 91, 50, 6, 7, 89, 9_001, 262] {
            assert!(
                !is_rejection_of_this_document(&write_error(code)),
                "code {code} means the node is unavailable: the write must be retried"
            );
        }
    }

    #[test]
    fn a_document_error_is_a_refusal() {
        // 121 DocumentValidationFailure, 2 BadValue, 17_419 document too large.
        for code in [121, 2, 17_419] {
            assert!(
                is_rejection_of_this_document(&write_error(code)),
                "code {code}"
            );
        }
    }
}
