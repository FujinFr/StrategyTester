// Shared by every Hyperliquid POST call: JSON body, timeout, 2xx check. Not an endpoint itself.
import { postJson } from '../../common/post-json';
import { HyperliquidRequestError } from '../errors/hyperliquid.errors';
import { HYPERLIQUID_TIMEOUT_MS } from '../hyperliquid.constants';

export function post(url: string, headers: Record<string, string>, body: unknown): Promise<Response> {
  return postJson(url, headers, body, HYPERLIQUID_TIMEOUT_MS, (m) => new HyperliquidRequestError(m));
}
