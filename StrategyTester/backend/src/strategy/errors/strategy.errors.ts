/** The AI never produced a valid rule within MAX_PARSE_ATTEMPTS → 422, with the last error. */
export class RuleGenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RuleGenerationError';
  }
}

/** Ollama cannot be reached (down, timeout, bad answer) → 503. */
export class AiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiUnavailableError';
  }
}
