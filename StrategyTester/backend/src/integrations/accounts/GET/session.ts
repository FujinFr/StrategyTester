// GET <ACCOUNTS_URL>/api/accounts/session with the cookie of the request we received.
// Same file in backend/ and memecoin/api/ (this one also times the call): the two services share no code (ADR-019), only this contract.
import { z } from 'zod';
import { timedFetch } from '../../common/timed-fetch';
import { AccountsRequestError } from '../errors/accounts.errors';

const SESSION_PATH = '/api/accounts/session';
const ACCOUNTS_TIMEOUT_MS = 3_000;
const UNAUTHORIZED = 401;

const SessionSchema = z.object({ id: z.string().min(1) });

/** True when the cookie belongs to a signed-in user, false when accounts refuses it; anything else throws. */
export async function hasSession(accountsUrl: string, cookie: string): Promise<boolean> {
  const { status, body } = await askAccounts(new URL(SESSION_PATH, accountsUrl), cookie);
  if (status === UNAUTHORIZED) {
    return false;
  }
  // the body is checked too: a wrong ACCOUNTS_URL that answers 200 to everything must not let everybody in
  if (status !== 200 || !SessionSchema.safeParse(body).success) {
    throw new AccountsRequestError(`unexpected answer (HTTP ${status})`);
  }
  return true;
}

async function askAccounts(url: URL, cookie: string): Promise<{ status: number; body: unknown }> {
  try {
    const response: Response = await timedFetch(url, {
      headers: { cookie },
      redirect: 'error',
      signal: AbortSignal.timeout(ACCOUNTS_TIMEOUT_MS),
    }, ({ ok, status }) => ok || status === UNAUTHORIZED);
    return { status: response.status, body: await response.json().catch(() => null) };
  } catch (cause) {
    throw new AccountsRequestError(`request failed (${cause instanceof Error ? cause.message : String(cause)})`);
  }
}
