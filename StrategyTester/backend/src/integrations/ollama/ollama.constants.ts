// The base URL and the model are NOT here: they come from the env (OLLAMA_URL, OLLAMA_MODEL).
/** A local LLM can take a while on a long structured answer. */
export const OLLAMA_TIMEOUT_MS = 120_000;
/** Cap on generated tokens: a runaway answer stops early (a rule is far smaller). */
export const OLLAMA_MAX_TOKENS = 4096;
