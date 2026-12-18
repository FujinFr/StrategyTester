//! Reading MongoDB driver errors, shared by every repository.

use mongodb::error::{ErrorKind, WriteFailure};

/// MongoDB's "duplicate key" error code.
pub(crate) const DUPLICATE_KEY: i32 = 11_000;

/// `true` when a write failed because a unique index already holds the key (code 11000).
pub(crate) fn is_duplicate_key(error: &mongodb::error::Error) -> bool {
    matches!(
        error.kind.as_ref(),
        ErrorKind::Write(WriteFailure::WriteError(failure)) if failure.code == DUPLICATE_KEY
    )
}

#[cfg(test)]
pub(crate) use tests::write_error;

#[cfg(test)]
mod tests {
    use mongodb::bson::{self, doc};
    use mongodb::error::{Error, WriteError};

    use super::*;

    /// A write error as the server would send it (`WriteError` is `#[non_exhaustive]`: built by
    /// deserialisation, like the driver does).
    pub(crate) fn write_error(code: i32) -> Error {
        let write_error: WriteError =
            bson::from_document(doc! { "code": code, "errmsg": "test" }).unwrap();
        Error::from(ErrorKind::Write(WriteFailure::WriteError(write_error)))
    }

    #[test]
    fn a_duplicate_key_is_recognised() {
        assert!(is_duplicate_key(&write_error(DUPLICATE_KEY)));
        assert!(!is_duplicate_key(&write_error(189)));
    }
}
