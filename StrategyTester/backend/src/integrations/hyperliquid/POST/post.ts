// Shared by every Hyperliquid POST call: JSON body, timeout, 2xx check. Not an endpoint itself.
import { HyperliquidRequestError } from '../errors/hyperliquid.errors';
import { HYPERLIQUID_TIMEOUT_MS } from '../hyperliquid.constants';

export async function post(
  url: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(HYPERLIQUID_TIMEOUT_MS),
    });
  } catch (cause) {
    throw new HyperliquidRequestError(`request failed (${cause instanceof Error ? cause.message : String(cause)})`);
  }
  if (!response.ok) throw new HyperliquidRequestError(`HTTP ${response.status}`);
  return response;
}
