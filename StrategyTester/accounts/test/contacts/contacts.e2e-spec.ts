// /api/accounts/x-contacts against a real MongoDB (testcontainers). Without Docker the suite is reported as skipped.
import type { NestExpressApplication } from '@nestjs/platform-express';
import { getConnectionToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import type { Connection } from 'mongoose';
import request from 'supertest';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp } from '../utils/test-app';
import { PUBLIC_URL } from '../utils/test-env';

const URL = '/api/accounts/x-contacts';
const PASSWORD = 'correct horse battery';

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the contacts tests cannot run');
}

(docker ? describe : describe.skip)('/x-contacts, with a database', () => {
  let container: StartedMongoDBContainer;
  let app: NestExpressApplication;
  let users = 0;

  /** A new user; returns their cookies. */
  async function signUp(): Promise<string[]> {
    const res = await request(app.getHttpServer()).post('/api/accounts/auth/sign-up/email').set('Origin', PUBLIC_URL)
      .send({ email: `user${++users}@example.com`, password: PASSWORD, name: 'U' });
    return (res.headers['set-cookie'] as unknown as string[]).map((line) => line.split(';')[0] ?? '');
  }
  const call = (cookie: string[], method: 'get' | 'post' | 'delete', path = '', body?: object) => {
    const req = request(app.getHttpServer())[method](`${URL}${path}`).set('Cookie', cookie);
    return body === undefined ? req : req.send(body);
  };
  const handles = async (cookie: string[]): Promise<string[]> =>
    ((await call(cookie, 'get')).body as { items: Array<{ handle: string }> }).items.map(({ handle }) => handle);

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    const testApp = await createTestApp(`${container.getConnectionString()}/accounts?directConnection=true`);
    app = testApp.app;
    await testApp.lifecycle.indexesSynced;
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  it('answers 401 on every route without a session', async () => {
    for (const [method, path] of [['get', ''], ['post', ''], ['post', '/import'], ['delete', ''], ['delete', '/solana']] as const) {
      expect((await call([], method, path)).status).toBe(401);
    }
  });

  it('adds, lists by handle, refuses a duplicate and a bad handle, removes', async () => {
    const cookie = await signUp();
    const created = await call(cookie, 'post', '', { handle: 'https://x.com/Solana', label: ' Solana ' });
    expect(created.status).toBe(201);
    expect(created.body).toEqual({ handle: 'solana', label: 'Solana', createdAt: expect.stringMatching(/^\d{4}-.*Z$/) });
    await call(cookie, 'post', '', { handle: 'jup' });
    expect(await handles(cookie)).toEqual(['jup', 'solana']);

    expect((await call(cookie, 'post', '', { handle: '@SOLANA' })).status).toBe(409);
    expect((await call(cookie, 'post', '', { handle: 'not a handle' })).status).toBe(400);
    expect((await call(cookie, 'post', '', { handle: { $gt: '' } })).status).toBe(400);

    expect((await call(cookie, 'delete', '/Solana')).status).toBe(204);
    expect((await call(cookie, 'delete', '/solana')).status).toBe(404);
    expect(await handles(cookie)).toEqual(['jup']);
  });

  it('imports a CSV: adds what is missing, counts the rest, keeps the labels already there', async () => {
    const cookie = await signUp();
    await call(cookie, 'post', '', { handle: 'solana', label: 'mine' });
    const res = await call(cookie, 'post', '/import', { csv: 'handle;nom\n@solana;other\njup;Jupiter\noops oops;x' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ added: 1, alreadyPresent: 1, rejectedCount: 1, rejected: [{ line: 4, value: 'oops oops' }] });
    expect((await call(cookie, 'get')).body.items).toMatchObject([{ handle: 'jup', label: 'Jupiter' }, { handle: 'solana', label: 'mine' }]);
  });

  it('refuses an empty file and one that passes the limit, without adding anything', async () => {
    const cookie = await signUp();
    expect((await call(cookie, 'post', '/import', { csv: 'handle' })).status).toBe(400);
    expect((await call(cookie, 'post', '/import', { csv: '@a,"A\n@b' })).status).toBe(400);
    const lines = (count: number, prefix: string) => Array.from({ length: count }, (_, k) => `${prefix}${k}`).join('\n');
    expect((await call(cookie, 'post', '/import', { csv: lines(5001, 'a') })).status).toBe(409);
    expect((await call(cookie, 'post', '/import', { csv: lines(5000, 'a') })).body).toMatchObject({ added: 5000 });
    expect((await call(cookie, 'post', '/import', { csv: 'one_more' })).status).toBe(409);
    expect((await call(cookie, 'post', '', { handle: 'one_more' })).status).toBe(409);
    expect((await call(cookie, 'post', '/import', { csv: lines(5000, 'a') })).body).toMatchObject({ added: 0, alreadyPresent: 5000 });
  }, 30_000);

  it('never shows nor removes the contacts of another user', async () => {
    const [ada, bob] = [await signUp(), await signUp()];
    await call(ada, 'post', '', { handle: 'solana' });
    expect(await handles(bob)).toEqual([]);
    expect((await call(bob, 'delete', '/solana')).status).toBe(404);
    expect((await call(bob, 'delete')).status).toBe(204);
    expect(await handles(ada)).toEqual(['solana']);
  });

  it('erases the contacts with the account', async () => {
    const cookie = await signUp();
    await call(cookie, 'post', '', { handle: 'last_contact' });
    const model = app.get<Connection>(getConnectionToken()).model('Contact');
    expect(await model.countDocuments({ handle: 'last_contact' })).toBe(1);
    await request(app.getHttpServer()).post('/api/accounts/auth/delete-user').set('Origin', PUBLIC_URL).set('Cookie', cookie).send({ password: PASSWORD });
    expect(await model.countDocuments({ handle: 'last_contact' })).toBe(0);
  });
});
