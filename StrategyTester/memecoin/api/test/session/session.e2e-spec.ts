// Every route needs a session, checked with the accounts service (a local stand-in here).
import type { INestApplication } from '@nestjs/common';
import request, { type Response } from 'supertest';
import { startAccountsStub, VALID_COOKIE, type AccountsStub } from '../utils/accounts-stub';
import { createTestApp } from '../utils/test-app';

const ROUTE = '/api/memecoin/tokens?limit=0';

describe('Session guard', () => {
  let accounts: AccountsStub;
  let app: INestApplication;
  const get = (cookie?: string): Promise<Response> => {
    const pending = request(app.getHttpServer()).get(ROUTE);
    return cookie === undefined ? pending.then() : pending.set('Cookie', cookie).then();
  };

  beforeEach(async () => {
    accounts = await startAccountsStub();
    // no database: a request the guard lets in goes on to a 400 on its query
    ({ app } = await createTestApp('mongodb://127.0.0.1:1/memecoin', { ACCOUNTS_URL: accounts.url, OUTSIDE_RATE_LIMIT_PER_MIN: '2' }));
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
    await accounts.close();
  });

  it('refuses a request without a cookie, without asking the accounts service', async () => {
    const res = await get();
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ status: 401, detail: 'sign in first' });
    expect(accounts.calls).toEqual([]);
  });

  it('refuses a cookie the accounts service refuses, and asks again next time', async () => {
    expect((await get('st.session_token=expired')).status).toBe(401);
    expect((await get('st.session_token=expired')).status).toBe(401);
    expect(accounts.calls).toEqual(['/api/accounts/session', '/api/accounts/session']);
  });

  it('lets a signed-in user in, and trusts the session for 5 seconds only', async () => {
    const now = jest.spyOn(performance, 'now');
    now.mockReturnValue(1_000_000);
    expect((await get(VALID_COOKIE)).status).toBe(400);
    now.mockReturnValue(1_004_999);
    expect((await get(VALID_COOKIE)).status).toBe(400);
    expect(accounts.calls).toHaveLength(1);

    accounts.answer = (res) => res.writeHead(401).end(); // signed out meanwhile
    now.mockReturnValue(1_005_000);
    expect((await get(VALID_COOKIE)).status).toBe(401);
  });

  it.each<[string, AccountsStub['answer']]>([
    ['fails', (res) => res.writeHead(500).end()],
    ['is another service that answers 200 to everything', (res) => res.writeHead(200, { 'Content-Type': 'text/html' }).end('<html></html>')],
    ['redirects', (res) => res.writeHead(302, { Location: '/' }).end()],
    ['cuts the connection', (res) => res.destroy()],
  ])('answers 503, never lets in, when the accounts service %s', async (_case, answer) => {
    accounts.answer = answer;
    const res = await get(VALID_COOKIE);
    expect(res.status).toBe(503);
    expect(res.body.detail).toBe('the accounts service does not answer');
  });

  it('leaves the routes with their own protection alone: health, the Helius webhook, the admin token', async () => {
    const server = app.getHttpServer();
    expect((await request(server).get('/api/memecoin/health')).body).toEqual({ ok: false, db: 'down' });
    const helius = await request(server).post('/api/memecoin/webhooks/helius').send([]);
    expect([helius.status, helius.body.detail]).toEqual([401, 'Unauthorized']); // HeliusAuthGuard
    const adminToken = 'a'.repeat(32); // utils/test-env.ts
    const admin = [
      request(server).post('/api/memecoin/watched-wallets').send({ address: 'x' }),
      request(server).delete('/api/memecoin/watched-wallets/x'),
    ];
    for (const pending of admin) {
      expect((await pending.set('Authorization', `Bearer ${adminToken}`)).status).toBe(400); // past the guards, stopped by the validation
    }
    expect(accounts.calls).toEqual([]);
  });

  it('asks for a tweet verification: a signed-in user, a few times a minute; the admin token is not enough', async () => {
    const verify = () => request(app.getHttpServer()).post('/api/memecoin/tweets/verify').send({});
    expect((await verify().set('Authorization', `Bearer ${'a'.repeat(32)}`)).status).toBe(401);
    expect((await verify().set('Cookie', VALID_COOKIE)).status).toBe(400); // past the guards, stopped by the validation
    expect((await verify().set('Cookie', VALID_COOKIE)).status).toBe(429); // the refused one counts too
    expect((await get(VALID_COOKIE)).status).toBe(400); // the other routes keep their own limit
  });
});
