// One fetch wrapper for every module: RELATIVE url (nginx/Vite proxy routes /api/...), JSON,
// and an HttpError carrying the status plus the RFC 9457 `detail` / `engineCode` of the backend.
export class HttpError extends Error {
  readonly status: number;
  readonly body: string;
  /** problem+json `detail`, when the body is one. */
  readonly detail?: string;
  /** Engine code (1-5) or -1 for an error outside the engine; undefined if absent. */
  readonly engineCode?: number;

  constructor(status: number, body: string) {
    super(`HTTP ${status}`);
    this.status = status;
    this.body = body;
    const problem = parseProblem(body);
    this.detail = problem.detail;
    this.engineCode = problem.engineCode;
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

async function readResponse<T>(response: Response): Promise<T> {
  const text: string = await response.text();
  if (!response.ok) throw new HttpError(response.status, text);
  try {
    return JSON.parse(text) as T;
  } catch {
    // a 2xx that is not JSON (an HTML page from a proxy): an HTTP problem, not a network one
    throw new HttpError(response.status, text);
  }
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
