// An API error → { title, detail } shown to the user, by HTTP status. Pure, and the same for every feature:
// texts that only make sense for one API (engine codes, the AI's 422) live in that feature and fall back on this one.
// The backend's own `detail` stays the precision line.
import { HttpError } from '@/common/api/http';

export interface ErrorDescription {
  title: string;
  detail?: string;
}

const MAX_RAW_DETAIL_LENGTH = 200;
const RETRY_IN_SECONDS_UP_TO = 90;

export function describeHttpError(error: unknown): ErrorDescription {
  if (!(error instanceof HttpError)) return describeNonHttpError(error);
  return describeStatus(error, httpErrorDetail(error));
}

/** The precision line of an HttpError: the problem+json `detail`, else a short plain-text body. */
export function httpErrorDetail(error: HttpError): string | undefined {
  return error.detail ?? shortRawBody(error.body);
}

/** fetch rejects with a TypeError when the server cannot be reached; any other thrown value is a bug. */
function describeNonHttpError(error: unknown): ErrorDescription {
  if (error instanceof TypeError) {
    return { title: 'Server unreachable', detail: `Check your connection, and that the backend is running. (${error.message})` };
  }
  return { title: 'Unexpected error', detail: error instanceof Error ? error.message : String(error) };
}

function describeStatus(error: HttpError, detail: string | undefined): ErrorDescription {
  if (error.status < 400) {
    // a 2xx/3xx that is not JSON (proxy page, login redirect): the request did not reach our API
    return {
      title: 'Unexpected answer from the server',
      detail: 'The server answered something other than JSON (a proxy, or the network settings?).',
    };
  }
  switch (error.status) {
    case 400: return { title: 'Invalid request', detail };
    case 413: return { title: 'Request too large', detail };
    case 422: return { title: 'Request cannot be processed', detail };
    case 429: return { title: 'Too many requests', detail: retryHint(error.retryAfterSeconds) };
    case 502: return { title: 'Backend unreachable', detail: 'The proxy cannot reach the server.' };
    case 503: return { title: 'Service unavailable', detail };
    case 504:
    case 408:
      return {
        title: "The server did not answer in time",
        detail: 'The server is overloaded or the request takes too long: try again in a moment.',
      };
    default:
      return error.status >= 500
        ? { title: `Server error (${error.status})`, detail }
        : { title: `Request refused (${error.status})`, detail };
  }
}

function retryHint(retryAfterSeconds: number | undefined): string {
  if (retryAfterSeconds === undefined) return 'Wait about a minute, then try again.';
  return retryAfterSeconds <= RETRY_IN_SECONDS_UP_TO
    ? `Try again in ${retryAfterSeconds} s.`
    : `Try again in ${Math.ceil(retryAfterSeconds / 60)} min.`;
}

/** The raw body as a detail when it is not problem+json: plain text only (never HTML or JSON), cut at 200 characters. */
function shortRawBody(body: string): string | undefined {
  const text: string = body.trim();
  if (text === '' || /^[<{[]/.test(text)) return undefined;
  return text.length <= MAX_RAW_DETAIL_LENGTH ? text : `${text.slice(0, MAX_RAW_DETAIL_LENGTH).trimEnd()}…`;
}
