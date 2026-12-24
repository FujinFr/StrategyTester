//! Pure helpers shared by several folders: MongoDB error codes (`mongo`), the waits between
//! the tries of a write (`retry`), the bounded, log-safe excerpt of untrusted text (`text`) and the
//! clock (`time`).
//! No state, no I/O.

pub(crate) mod mongo;
pub(crate) mod retry;
pub(crate) mod text;
pub(crate) mod time;
