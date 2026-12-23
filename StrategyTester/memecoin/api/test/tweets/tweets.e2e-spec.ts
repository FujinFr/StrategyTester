// The tweet verification routes against a real MongoDB (testcontainers). The worker's side is played by direct updates.
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import type { Model } from 'mongoose';
import request from 'supertest';
import { TweetVerification } from '../../src/modules/tweets/entities/tweet-verification.entity';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp, type TestApp } from '../utils/test-app';

const VERIFY = '/api/memecoin/tweets/verify';
const ADMIN_TOKEN = 'a'.repeat(32);
const MINT = 'So11111111111111111111111111111111111111112';
const URL_OF_JACK = 'https://x.com/jack/status/1541815603606036480';
const MINUTE_MS = 60_000;

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the tweets tests cannot run');
}

(docker ? describe : describe.skip)('tweet verifications, with a database', () => {
  let container: StartedMongoDBContainer;
  let app: INestApplication;
  let Verifications: Model<TweetVerification>;

  const get = (path: string) => request(app.getHttpServer()).get(`/api/memecoin${path}`);
  const verify = (body: object, token: string = ADMIN_TOKEN) =>
    request(app.getHttpServer()).post(VERIFY).set('Authorization', `Bearer ${token}`).send(body);
  const finish = (checkedAt: Date) =>
    Verifications.updateMany({}, { $set: { status: 'done', verdict: 'authentic', reasons: ['ok'], author: 'jack', attempts: 3, checkedAt } });

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    const testApp: TestApp = await createTestApp(`${container.getConnectionString()}/memecoin?directConnection=true`);
    app = testApp.app;
    await testApp.lifecycle.indexesSynced;
    Verifications = app.get<Model<TweetVerification>>(getModelToken(TweetVerification.name));
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop();
  }, 30_000);

  beforeEach(async () => {
    await Verifications.deleteMany({});
  });

  it('refuses a request without the admin token and stores nothing', async () => {
    expect((await request(app.getHttpServer()).post(VERIFY).send({ url: URL_OF_JACK })).status).toBe(401);
    expect((await verify({ url: URL_OF_JACK }, 'b'.repeat(32))).status).toBe(401);
    expect(await Verifications.countDocuments()).toBe(0);
  });

  it.each([
    [{}], [{ url: 20 }], [{ url: 'https://x.com/jack' }], [{ url: 'https://evil.io/jack/status/20' }],
    [{ url: `${URL_OF_JACK}?${'a'.repeat(2048)}` }], [{ url: URL_OF_JACK, mint: 'nope' }], [{ url: { $gt: '' } }],
  ])('answers 400 to %j', async (body) => {
    const res = await verify(body);
    expect(res.status).toBe(400);
    expect(res.type).toBe('application/problem+json');
  });

  it('queues a request the worker can take at once, and gives it back by id', async () => {
    const res = await verify({ url: 'https://twitter.com/Jack/status/1541815603606036480?s=20', mint: MINT });
    expect(res.status).toBe(202);
    expect(res.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/), tweetId: '1541815603606036480', account: 'jack', mint: MINT, status: 'pending',
      verdict: null, reasons: [], author: null, postedAt: null, requestedAt: expect.any(String), checkedAt: null,
    });
    const stored = await Verifications.findOne().lean().exec();
    expect(stored).toMatchObject({ status: 'pending', attempts: 0, lastFoundAt: null });
    expect(stored?.nextAttemptAt).toBeInstanceOf(Date);
    expect(stored?.nextAttemptAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect((await get(`/tweets/verifications/${res.body.id}`)).body).toEqual(res.body);
  });

  it('answers one document to the same tweet asked many times at once', async () => {
    const answers = await Promise.all(Array.from({ length: 8 }, () => verify({ url: URL_OF_JACK })));
    expect(answers.map((res) => res.status)).toEqual(Array(8).fill(202));
    expect(new Set(answers.map((res) => res.body.id)).size).toBe(1);
    expect(await Verifications.countDocuments()).toBe(1);
  });

  it('keeps apart the same tweet under another name or for another token', async () => {
    await verify({ url: URL_OF_JACK });
    await verify({ url: URL_OF_JACK.replace('jack', 'elonmusk') });
    await verify({ url: URL_OF_JACK, mint: MINT });
    expect(await Verifications.countDocuments()).toBe(3);
  });

  it('serves a recent report as it is, and asks again for an old one while keeping it readable', async () => {
    const { id } = (await verify({ url: URL_OF_JACK })).body;
    await finish(new Date(Date.now() - 9 * MINUTE_MS));
    expect((await verify({ url: URL_OF_JACK })).body).toMatchObject({ id, status: 'done', verdict: 'authentic' });

    await finish(new Date(Date.now() - 11 * MINUTE_MS));
    expect((await verify({ url: URL_OF_JACK })).body).toMatchObject({ id, status: 'pending', verdict: 'authentic', reasons: ['ok'] });
    expect(await Verifications.findOne().lean().exec()).toMatchObject({ attempts: 0 });
  });

  it('asks again after a minute when X never answered, even about a tweet found long ago', async () => {
    const now: number = Date.now();
    const finishAs = (ageMs: number, lastFoundAgeMs: number | null) => Verifications.updateMany({}, { $set: {
      status: 'done', verdict: 'unverifiable', reasons: ['x'], attempts: 5, checkedAt: new Date(now - ageMs),
      lastFoundAt: lastFoundAgeMs === null ? null : new Date(now - lastFoundAgeMs),
    } });
    const statusAfter = async (ageMs: number, lastFoundAgeMs: number | null) => {
      await finishAs(ageMs, lastFoundAgeMs);
      return ((await verify({ url: 'https://x.com/jack/status/20' }).expect(202)).body as { status: string }).status;
    };
    await verify({ url: 'https://x.com/jack/status/20' }).expect(202);
    expect(await statusAfter(30_000, null)).toBe('done');
    expect(await statusAfter(120_000, null)).toBe('pending');
    expect(await statusAfter(120_000, 86_400_000)).toBe('pending');
    expect(await statusAfter(120_000, 120_000)).toBe('done'); // found, only unrelated to the token
  });

  it('lists the verifications of a token, last requested first', async () => {
    await verify({ url: 'https://x.com/i/status/20', mint: MINT });
    await verify({ url: URL_OF_JACK, mint: MINT });
    await verify({ url: 'https://x.com/i/status/21' });
    const res = await get(`/tokens/${MINT}/tweet-verifications`);
    expect(res.status).toBe(200);
    expect(res.body.items.map((item: { tweetId: string }) => item.tweetId)).toEqual(['1541815603606036480', '20']);
  });

  it('answers an empty list for an unknown mint, 400 for a bad one', async () => {
    expect((await get(`/tokens/${MINT}/tweet-verifications`)).body).toEqual({ items: [] });
    expect((await get('/tokens/nope/tweet-verifications')).status).toBe(400);
  });

  it('answers 404 to an unknown verification, 400 to a bad id', async () => {
    expect((await get('/tweets/verifications/5f8f8c44b54764421b7156c3')).status).toBe(404);
    expect((await get('/tweets/verifications/nope')).status).toBe(400);
  });
});
