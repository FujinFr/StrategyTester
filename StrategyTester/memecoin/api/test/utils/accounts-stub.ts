// A stand-in for the accounts service: GET /api/accounts/session, 200 for VALID_COOKIE and 401 otherwise.
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export const VALID_COOKIE = 'st.session_token=valid';

export interface AccountsStub {
  url: string;
  /** Path of every request received. */
  calls: string[];
  /** Replaces the normal answer (an outage, a wrong service…); undefined puts it back. */
  answer: ((response: ServerResponse) => void) | undefined;
  close(): Promise<void>;
}

export async function startAccountsStub(): Promise<AccountsStub> {
  const server: Server = createServer((request, response) => {
    stub.calls.push(request.url ?? '');
    (stub.answer ?? ((res) => answerSession(request, res)))(response);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const stub: AccountsStub = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    calls: [],
    answer: undefined,
    close: () => new Promise((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    }),
  };
  return stub;
}

function answerSession(request: IncomingMessage, response: ServerResponse): void {
  const signedIn: boolean = request.headers.cookie === VALID_COOKIE;
  response.writeHead(signedIn ? 200 : 401, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify(signedIn ? { id: 'user1', email: 'user@example.test', name: 'User' } : { status: 401 }));
}
