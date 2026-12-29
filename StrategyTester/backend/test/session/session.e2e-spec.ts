// Every route needs a session, checked with the accounts service (a local stand-in here).
import type { INestApplication } from '@nestjs/common';
import request, { type Response } from 'supertest';
import { startAccountsStub, VALID_COOKIE, type AccountsStub } from '../utils/accounts-stub';
import { MarketDataRepository } from '../../src/market-data/repositories/market-data.repository';
import { createTestApp } from '../utils/test-app';
import { testEnv } from '../utils/test-env';

const ROUTE = '/api/market-data/coins';

describe('Session guard', () => {
  let accounts: AccountsStub;
  let app: INestApplication;
  const get = (cookie?: string): Promise<Response> => {
    const pending = request(app.getHttpServer()).get(ROUTE);
    return cookie === undefined ? pending.then() : pending.set('Cookie', cookie).then();
  };

  beforeEach(async () => {
    accounts = await startAccountsStub();
    app = await createTestApp({ ...testEnv, ACCOUNTS_URL: accounts.url }, undefined,
      [{ provide: MarketDataRepository, useValue: { findCoins: async () => [] } }], false);
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    await app.close();
    await accounts.close();
  });

  it('refuses a request without a cookie, without asking the accounts service', async () => {
    const res = await get();
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ status: 401, detail: 'sign in first', engineCode: -1 });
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
    expect((await get(VALID_COOKIE)).status).toBe(200);
    now.mockReturnValue(1_004_999);
    expect((await get(VALID_COOKIE)).status).toBe(200);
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
});
