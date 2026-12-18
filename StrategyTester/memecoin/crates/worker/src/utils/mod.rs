//! Pure helpers shared by several folders: MongoDB error codes (`mongo`) and the bounded,
//! log-safe excerpt of untrusted text (`text`). No state, no I/O.

pub(crate) mod mongo;
pub(crate) mod text;
