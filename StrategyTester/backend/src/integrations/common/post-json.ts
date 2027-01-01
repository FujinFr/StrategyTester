// Shared by every integration: fetch POST with a JSON body, a timeout and a 2xx check.
// `toError` lets each API raise its own error class (all extend IntegrationRequestError).
import type { IntegrationRequestError } from './errors/integration.errors';
import { timedFetch } from './timed-fetch';

export async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
  toError: (message: string) => IntegrationRequestError,
): Promise<Response> {
  let response: Response;
  try {
    response = await timedFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (cause) {
    throw toError(`request failed (${cause instanceof Error ? cause.message : String(cause)})`);
  }
  if (!response.ok) throw toError(`HTTP ${response.status}`);
  return response;
}
