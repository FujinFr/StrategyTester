// The base URL and the model are NOT here: they come from the env (OLLAMA_URL, OLLAMA_MODEL).
/** A local LLM can take a while on a long structured answer. */
export const OLLAMA_TIMEOUT_MS = 120_000;
/** Cap on generated tokens: a runaway answer stops early (a rule is far smaller). */
export const OLLAMA_MAX_TOKENS = 4096;
/**
 * Size of the context, prompt and answer together. The schema alone takes about 4,000 tokens, close to Ollama's default:
 * past it, the oldest messages are dropped in silence (on a repair, the sentence of the user). A larger one costs memory.
 */
export const OLLAMA_CONTEXT_TOKENS = 16_384;
