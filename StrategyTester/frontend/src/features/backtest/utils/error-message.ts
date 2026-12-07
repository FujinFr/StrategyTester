// An API error → the sentence shown to the user, targeted by HTTP status and engineCode. Pure.
import { HttpError } from '@/common/api/http';

/** engineCode values the user can act on (mirror of backend EngineCode). */
const ENGINE_USER_VALUE_INCORRECT = 1;
const ENGINE_INVALID_RULE = 5;

export function errorMessage(error: unknown): string {
  if (!(error instanceof HttpError)) {
    return `Network error: ${error instanceof Error ? error.message : String(error)}`;
  }
  const detail = error.detail ?? error.body;
  switch (error.status) {
    case 400:
      if (error.engineCode === ENGINE_INVALID_RULE) return `Invalid rule: ${detail}`;
      if (error.engineCode === ENGINE_USER_VALUE_INCORRECT) return `Impossible value: ${detail}`;
      return `Invalid input: ${detail}`;
    case 422:
      return `The AI could not produce a valid rule. Rephrase your strategy.\n${detail}`;
    case 429: // per-IP rate limit of the backend (helmet + throttler)
      return 'Too many requests: wait a minute, then retry.';
    case 503:
      return `Service unavailable: ${detail}`;
    default:
      return error.status >= 500 ? `Server error (${error.status})` : `Request failed (${error.status}): ${detail}`;
  }
}
