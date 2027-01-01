// Accounts against a real MongoDB (testcontainers): sign-up, sign-in, the session the other services ask for,
// password change, account deletion. Without Docker the suite is reported as skipped.
import { createServer, type Server, type Socket } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import { mongo } from 'mongoose';
import request from 'supertest';
import { MAX_MAILS_PER_ADDRESS } from '../../src/modules/auth/utils/limit-mails';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp } from '../utils/test-app';
import { PUBLIC_URL } from '../utils/test-env';

const API = '/api/accounts';
const PASSWORD = 'correct horse battery';

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the auth tests cannot run');
}

(docker ? describe : describe.skip)('accounts, with a database', () => {
  let container: StartedMongoDBContainer;
  let app: NestExpressApplication;
  const uri = (db: string) => `${container.getConnectionString()}/${db}?directConnection=true`;

  const post = (path: string, body: object, cookie: string[] = [], origin = PUBLIC_URL) =>
    request(app.getHttpServer()).post(`${API}/auth${path}`).set('Origin', origin).set('Cookie', cookie).send(body);
  const session = (cookie: string[] = []) => request(app.getHttpServer()).get(`${API}/session`).set('Cookie', cookie);
  const cookiesOf = (res: request.Response): string[] =>
    ((res.headers['set-cookie'] as unknown as string[] | undefined) ?? []).map((line) => line.split(';')[0] ?? '');

  async function signUp(email: string): Promise<string[]> {
    const res = await post('/sign-up/email', { email, password: PASSWORD, name: 'Ada' });
    expect(res.status).toBe(200);
    return cookiesOf(res);
  }

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    ({ app } = await createTestApp(uri('accounts')));
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  it('signs up, then answers who the cookie belongs to, with the address in lower case', async () => {
    const res = await session(await signUp('Ada@Example.com'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: expect.stringMatching(/^[0-9a-f]{24}$/), email: 'ada@example.com', name: 'Ada' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('sends an HttpOnly, SameSite=Lax session cookie', async () => {
    const res = await post('/sign-up/email', { email: 'cookie@example.com', password: PASSWORD, name: 'C' });
    const line = (res.headers['set-cookie'] as unknown as string[]).find((value) => value.includes('session_token'));
    expect(line).toMatch(/HttpOnly/i);
    expect(line).toMatch(/SameSite=Lax/i);
  });

  it('answers 401 problem details without a cookie, or with a forged one', async () => {
    for (const cookie of [[], ['better-auth.session_token=forged.signature']]) {
      const res = await session(cookie);
      expect(res.status).toBe(401);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    }
  });

  it('refuses a wrong password, a short one, an invalid address and an address already taken', async () => {
    await signUp('taken@example.com');
    expect((await post('/sign-in/email', { email: 'taken@example.com', password: 'not the password' })).status).toBe(401);
    expect((await post('/sign-up/email', { email: 'short@example.com', password: '123456789', name: 'S' })).status).toBe(400);
    expect((await post('/sign-up/email', { email: 'not-an-address', password: PASSWORD, name: 'N' })).status).toBe(400);
    expect((await post('/sign-up/email', { email: 'TAKEN@example.com', password: PASSWORD, name: 'T' })).status).toBe(422);
  });

  it('refuses a signed-in request coming from another site', async () => {
    const cookie = await signUp('csrf@example.com');
    expect((await post('/sign-out', {}, cookie, 'https://evil.example')).status).toBe(403);
    expect((await session(cookie)).status).toBe(200);
  });

  it('closes the session on sign-out: the same cookie no longer works', async () => {
    const cookie = await signUp('out@example.com');
    expect((await post('/sign-out', {}, cookie)).status).toBe(200);
    expect((await session(cookie)).status).toBe(401);
  });

  it('renews a session in use, in the database and in the cookie together, and only through /auth/get-session', async () => {
    const cookie = await signUp('renew@example.com');
    const client = await new mongo.MongoClient(uri('accounts')).connect();
    try {
      const sessions = client.db().collection('session');
      const userId = new mongo.ObjectId(String((await session(cookie)).body.id));
      const soon = new Date(Date.now() + 2 * 86_400_000); // 7 days at sign-in: in use for 5
      expect((await sessions.updateOne({ userId }, { $set: { expiresAt: soon } })).modifiedCount).toBe(1);

      expect((await session(cookie)).status).toBe(200);
      expect((await sessions.findOne({ userId }))?.expiresAt).toEqual(soon);

      const renewed = await request(app.getHttpServer()).get(`${API}/auth/get-session`).set('Cookie', cookie);
      expect(renewed.body.user).toMatchObject({ email: 'renew@example.com' });
      expect(String(renewed.headers['set-cookie'])).toMatch(/session_token=.*Max-Age=604800/);
      expect((await sessions.findOne({ userId }))?.expiresAt.getTime()).toBeGreaterThan(soon.getTime());
    } finally {
      await client.close();
    }
  });

  it('changes the password and closes the other sessions', async () => {
    const first = await signUp('change@example.com');
    const second = cookiesOf(await post('/sign-in/email', { email: 'change@example.com', password: PASSWORD }));
    const newPassword = 'another long password';
    expect((await post('/change-password', { currentPassword: 'wrong password', newPassword }, first)).status).toBe(400);
    expect((await post('/change-password', { currentPassword: PASSWORD, newPassword, revokeOtherSessions: true }, first)).status).toBe(200);
    expect((await session(second)).status).toBe(401);
    expect((await post('/sign-in/email', { email: 'change@example.com', password: PASSWORD })).status).toBe(401);
    expect((await post('/sign-in/email', { email: 'change@example.com', password: newPassword })).status).toBe(200);
  });

  it('deletes the account only with the right password', async () => {
    const cookie = await signUp('delete@example.com');
    expect((await post('/delete-user', { password: 'wrong password' }, cookie)).status).toBe(400);
    expect((await session(cookie)).status).toBe(200);
    expect((await post('/delete-user', { password: PASSWORD }, cookie)).status).toBe(200);
    expect((await session(cookie)).status).toBe(401);
    expect((await post('/sign-in/email', { email: 'delete@example.com', password: PASSWORD })).status).toBe(401);
  });

  it('offers neither Google, Apple nor e-mails when their keys are missing', async () => {
    const res = await request(app.getHttpServer()).get(`${API}/sign-in-methods`);
    expect(res.body).toEqual({ google: false, apple: false, email: false });
    expect((await post('/sign-in/social', { provider: 'google', callbackURL: PUBLIC_URL })).status).toBe(404);
  });

  it('sends to Google and to Apple with our callback address once their keys are set', async () => {
    const { app: social } = await createTestApp(uri('social'), {
      GOOGLE_CLIENT_ID: 'g-id', GOOGLE_CLIENT_SECRET: 'g-secret', APPLE_CLIENT_ID: 'a-id', APPLE_CLIENT_SECRET: 'a-secret',
    });
    try {
      for (const [provider, host] of [['google', 'accounts.google.com'], ['apple', 'appleid.apple.com']]) {
        const res = await request(social.getHttpServer()).post(`${API}/auth/sign-in/social`).set('Origin', PUBLIC_URL)
          .send({ provider, callbackURL: `${PUBLIC_URL}/backtest` });
        expect(res.status).toBe(200);
        const url = new URL(res.body.url as string);
        expect(url.host).toBe(host);
        expect(url.searchParams.get('redirect_uri')).toBe(`${PUBLIC_URL}${API}/auth/callback/${provider}`);
      }
    } finally {
      await social.close();
    }
  }, 30_000);

  it('with a mail server: no session before the address is verified, by the link received', async () => {
    const smtp = await startSmtpSink();
    const { app: mailing } = await createTestApp(uri('mailing'), { SMTP_URL: `smtp://127.0.0.1:${smtp.port}`, MAIL_FROM: 'app@example.com' });
    const send = (path: string, body: object) => request(mailing.getHttpServer()).post(`${API}/auth${path}`).set('Origin', PUBLIC_URL).send(body);
    try {
      const signedUp = await send('/sign-up/email', { email: 'mail@example.com', password: PASSWORD, name: 'M' });
      expect(signedUp.status).toBe(200);
      expect(cookiesOf(signedUp)).toEqual([]);
      expect((await send('/sign-in/email', { email: 'mail@example.com', password: PASSWORD })).status).toBe(403);

      const link = new URL(await smtp.linkMatching(/\/verify-email\?/));
      expect(link.origin).toBe(PUBLIC_URL);
      const verified = await request(mailing.getHttpServer()).get(`${link.pathname}${link.search}`);
      expect(cookiesOf(verified).some((cookie) => cookie.includes('session_token'))).toBe(true);

      expect((await send('/request-password-reset', { email: 'mail@example.com', redirectTo: `${PUBLIC_URL}/reset-password` })).status).toBe(200);
      const token = new URL(await smtp.linkMatching(/\/reset-password\//)).pathname.split('/').at(-1);
      expect((await send('/reset-password', { token, newPassword: 'a brand new password' })).status).toBe(200);
      expect((await send('/sign-in/email', { email: 'mail@example.com', password: 'a brand new password' })).status).toBe(200);

      // the same answer as for a new address; the owner is told by mail
      const again = await send('/sign-up/email', { email: 'mail@example.com', password: PASSWORD, name: 'M' });
      expect(again.status).toBe(200);
      expect(again.body.token).toBeNull();
      expect(await smtp.linkMatching(/\/forgot-password$/)).toBe(`${PUBLIC_URL}/forgot-password`);

      // asked again and again: the answer stays the same, the mailbox is spared
      for (let i = 0; i < MAX_MAILS_PER_ADDRESS + 2; i++) {
        expect((await send('/request-password-reset', { email: 'mail@example.com', redirectTo: `${PUBLIC_URL}/reset-password` })).status).toBe(200);
      }
      // the mails leave after the answers: wait for the last one allowed, then long enough to see one too many
      for (let i = 0; i < 50 && smtp.countLinks(/\/reset-password\//) < MAX_MAILS_PER_ADDRESS; i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(smtp.countLinks(/\/reset-password\//)).toBe(MAX_MAILS_PER_ADDRESS);
    } finally {
      await mailing.close();
      smtp.close();
    }
  }, 30_000);
});

interface SmtpSink {
  port: number;
  /** The first link received that matches, waiting for it a few seconds. */
  linkMatching(pattern: RegExp): Promise<string>;
  countLinks(pattern: RegExp): number;
  close(): void;
}

/** The few SMTP answers nodemailer needs; keeps what it is sent. */
async function startSmtpSink(): Promise<SmtpSink> {
  let received = '';
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.write('220 sink\r\n');
    let inData = false;
    socket.on('data', (chunk) => {
      const text = chunk.toString();
      if (inData) {
        received += text;
        if (received.endsWith('\r\n.\r\n')) { inData = false; socket.write('250 ok\r\n'); }
        return;
      }
      if (/^DATA/i.test(text)) { inData = true; socket.write('354 go\r\n'); return; }
      socket.write(/^QUIT/i.test(text) ? '221 bye\r\n' : '250 ok\r\n');
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const links = () => received.replace(/=\r\n/g, '').replace(/=3D/g, '=').match(/http\S+/g) ?? [];
  return {
    port: (server.address() as { port: number }).port,
    async linkMatching(pattern) {
      for (let attempt = 0; attempt < 50; attempt++) {
        const link = links().find((candidate) => pattern.test(candidate));
        if (link !== undefined) return link;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error(`no link matching ${pattern} in: ${received}`);
    },
    countLinks: (pattern) => links().filter((link) => pattern.test(link)).length,
    close() {
      sockets.forEach((socket) => socket.destroy());
      server.close();
    },
  };
}
