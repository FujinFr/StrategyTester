// One fetch wrapper for every module: RELATIVE url (nginx/Vite proxy routes /api/...), JSON,
// and an HttpError carrying the status plus the RFC 9457 `detail` / `engineCode` of the backend (and Retry-After).
export class HttpError extends Error {
  readonly status: number;
  readonly body: string;
  /** problem+json `detail`, when the body is one. */
  readonly detail?: string;
  /** Engine code (1-5) or -1 for an error outside the engine; undefined if absent. */
  readonly engineCode?: number;
  /** Retry-After header in seconds (429), when present and in ]0, 24 h]. */
  readonly retryAfterSeconds?: number;

  constructor(status: number, body: string, retryAfterSeconds?: number) {
    super(`HTTP ${status}`);
    this.status = status;
    this.body = body;
    const problem = parseProblem(body);
    this.detail = problem.detail;
    this.engineCode = problem.engineCode;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** TanStack Query `retry` policy: a 4xx answer will not change by asking again (unknown mint, bad request); network / 5xx errors get 2 retries. */
export function shouldRetryRequest(failureCount: number, error: unknown): boolean {
  const clientError = error instanceof HttpError && error.status >= 400 && error.status < 500;
  return !clientError && failureCount < 2;
}

export async function getJson<T>(path: string): Promise<T> {
  return readResponse<T>(await fetch(path));
}

export async function postJson<T>(path: string, body: unknown): Promise<T> {
  const response: Response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return readResponse<T>(response);
}

/** DELETE answered by an empty 204. */
export async function deleteResource(path: string): Promise<void> {
  const response: Response = await fetch(path, { method: 'DELETE' });
  if (!response.ok) await readResponse(response); // throws the HttpError
}

async function readResponse<T>(response: Response): Promise<T> {
  const text: string = await response.text();
  if (!response.ok) throw new HttpError(response.status, text, parseRetryAfter(response.headers.get('Retry-After')));
  try {
    return JSON.parse(text) as T;
  } catch {
    // a 2xx that is not JSON (an HTML page from a proxy): an HTTP problem, not a network one
    throw new HttpError(response.status, text);
  }
}

const MAX_RETRY_AFTER_SECONDS = 24 * 60 * 60;

/** Retry-After as seconds in ]0, 24 h]; the HTTP-date form, zero, decimals and anything else are ignored. */
function parseRetryAfter(header: string | null): number | undefined {
  const text: string = header?.trim() ?? '';
  if (!/^\d{1,6}$/.test(text)) return undefined;
  const seconds: number = Number(text);
  return seconds > 0 && seconds <= MAX_RETRY_AFTER_SECONDS ? seconds : undefined;
}

/** The typed fields of a problem+json body; a non-JSON body (proxy page) yields nothing. */
function parseProblem(body: string): { detail?: string; engineCode?: number } {
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== 'object' || parsed === null) return {};
    const { detail, engineCode } = parsed as { detail?: unknown; engineCode?: unknown };
    return {
      detail: typeof detail === 'string' ? detail : undefined,
      engineCode: typeof engineCode === 'number' ? engineCode : undefined,
    };
  } catch {
    return {};
  }
}
