// POST /api/memecoin/webhooks/helius against a real MongoDB (testcontainers; without Docker the suite is
// reported as skipped, see utils/docker.ts). Spec §10.2 and §16: no secret or a wrong one → 401, invalid body → 400,
// too large → 413, one job per transaction signature (Helius may resend), several events per delivery.
// MongoDB: https://node.testcontainers.org/modules/mongodb/
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import type { Model } from 'mongoose';
import request from 'supertest';
import { Job } from '../../src/modules/webhooks/entities/job.entity';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp, type TestApp } from '../utils/test-app';

const URL = '/api/memecoin/webhooks/helius';
const SECRET = 'b'.repeat(32); // test-env.ts default of HELIUS_WEBHOOK_AUTH_SECRET

const event = (signature: string, amount: number = 1_000_000) => ({
  signature,
  feePayer: 'Wallet1111111111111111111111111111111111111',
  timestamp: 1_765_000_000,
  fee: 5_000,
  accountData: [
    { account: 'Wallet1', nativeBalanceChange: -amount, tokenBalanceChanges: [] },
    {
      account: 'Ata1', nativeBalanceChange: 2_039_280,
      tokenBalanceChanges: [{ userAccount: 'Wallet1', tokenAccount: 'Ata1', mint: 'Mint1', rawTokenAmount: { decimals: 6, tokenAmount: '42500000' } }],
    },
  ],
});

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the webhook tests cannot run');
}

(docker ? describe : describe.skip)('POST /api/memecoin/webhooks/helius', () => {
  let container: StartedMongoDBContainer;
  let app: INestApplication;
  let Jobs: Model<Job>;

  // secret: null = send no Authorization header at all (undefined would pick the default)
  const post = (body: unknown, secret: string | null = SECRET) => {
    const req = request(app.getHttpServer()).post(URL);
    return (secret === null ? req : req.set('Authorization', secret)).send(body as object);
  };

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    const testApp: TestApp = await createTestApp(`${container.getConnectionString()}/memecoin?directConnection=true`);
    app = testApp.app;
    await testApp.lifecycle.indexesSynced; // the unique index on `signature` is what makes the queue idempotent
    Jobs = app.get<Model<Job>>(getModelToken(Job.name));
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop();
  }, 30_000);

  beforeEach(async () => { await Jobs.deleteMany({}); });

  describe('the secret (checked before anything else)', () => {
    it.each([
      ['no Authorization header', null],
      ['a wrong secret of the same length', 'c'.repeat(32)],
      ['a secret that is a prefix of the right one', SECRET.slice(0, 31)],
      ['a secret longer than the right one', `${SECRET}x`],
      ['an empty secret', ''],
      ['a very long secret', 'b'.repeat(10_000)],
      ['the right secret with the Bearer scheme', `Bearer ${SECRET}`],
    ])('%s → 401 problem details, nothing queued', async (_name, secret) => {
      const res = await post([event('sig-401')], secret);
      expect(res.status).toBe(401);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      expect(res.body).toMatchObject({ type: 'about:blank', title: 'Unauthorized', status: 401, instance: URL });
      expect(await Jobs.countDocuments()).toBe(0);
    });

    it('answers 401 and not 400 when both the secret and the body are wrong', async () => {
      expect((await post({ not: 'an array' }, 'c'.repeat(32))).status).toBe(401);
    });

    it('does not echo anything of the rejected body in the response', async () => {
      const res = await post([{ signature: 'leak-me-please' }], 'c'.repeat(32));
      expect(JSON.stringify(res.body)).not.toContain('leak-me-please');
    });
  });

  describe('the body', () => {
    it.each([
      ['an object instead of an array', { signature: 'x' }],
      ['a string', '"hello"'],
      ['an event without a signature', [{ ...event('x'), signature: undefined }]],
      ['an empty signature', [event('')]],
      ['a signature that is not a string', [{ ...event('x'), signature: 42 }]],
      ['a timestamp that is not a number', [{ ...event('x'), timestamp: 'now' }]],
      ['a timestamp with a fraction', [{ ...event('x'), timestamp: 1.5 }]],
      ['accountData that is not an array', [{ ...event('x'), accountData: 'none' }]],
      ['a change above what a JS number holds exactly', [event('x', 1e300)]],
      ['one valid event and one invalid', [event('good'), { ...event('bad'), feePayer: 7 }]],
    ])('%s → 400, nothing queued (even the valid ones)', async (_name, body) => {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      expect(await Jobs.countDocuments()).toBe(0);
    });

    it('malformed JSON → 400', async () => {
      const res = await request(app.getHttpServer()).post(URL).set('Authorization', SECRET)
        .set('Content-Type', 'application/json').send('[{"signature":');
      expect(res.status).toBe(400);
    });

    it('a body over the route limit → 413, nothing queued', async () => {
      const res = await post([{ ...event('huge'), feePayer: 'x'.repeat(2_300_000) }]);
      expect(res.status).toBe(413);
      expect(await Jobs.countDocuments()).toBe(0);
    });

    it('a big but legitimate delivery (over 100 kB, Express default) is accepted: the limit is the route’s own', async () => {
      const events = Array.from({ length: 600 }, (_, k) => event(`big-${k}`));
      expect(JSON.stringify(events).length).toBeGreaterThan(150_000);
      const res = await post(events);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ accepted: 600, duplicates: 0 });
      expect(await Jobs.countDocuments()).toBe(600);
    });

    it('an empty array is a valid, empty delivery', async () => {
      const res = await post([]);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ accepted: 0, duplicates: 0 });
    });

    it('fields Helius sends and we do not use are ignored, and not stored', async () => {
      const res = await post([{ ...event('extra'), type: 'SWAP', source: 'PUMP_FUN', nativeTransfers: [{ amount: 1 }], instructions: [{ programId: 'P' }] }]);
      expect(res.status).toBe(200);
      const job = await Jobs.findOne({ signature: 'extra' }).lean();
      expect(job?.payload).not.toHaveProperty('instructions');
      expect(job?.payload).not.toHaveProperty('type');
    });
  });

  describe('the net changes of the accounts, read by the worker', () => {
    const accountData = [{
      account: 'TokenAccount1', nativeBalanceChange: 2_039_280,
      tokenBalanceChanges: [{ userAccount: 'Wallet1', tokenAccount: 'TokenAccount1', mint: 'Mint1', rawTokenAmount: { decimals: 6, tokenAmount: '18446744073709551615' } }],
    }];

    it('are stored as they came, exact', async () => {
      expect((await post([{ ...event('net'), fee: 5_000, accountData }])).status).toBe(200);
      expect((await Jobs.findOne().lean())?.payload).toMatchObject({ fee: 5_000, accountData });
    });

    it.each([
      ['a fee below zero', { fee: -1 }],
      ['a SOL change with decimals', { accountData: [{ ...accountData[0], nativeBalanceChange: 0.5 }] }],
      ['a token amount that is not an integer', { accountData: [{ ...accountData[0], tokenBalanceChanges: [{ userAccount: 'W', tokenAccount: 'T', mint: 'M', rawTokenAmount: { decimals: 6, tokenAmount: '1e3' } }] }] }],
    ])('%s → 400, nothing queued', async (_name, wrong) => {
      expect((await post([{ ...event('net'), ...wrong }])).status).toBe(400);
      expect(await Jobs.countDocuments()).toBe(0);
    });
  });

  describe('the queue', () => {
    it('erases a finished job after 7 days, never a pending one, and finds the due ones by index', async () => {
      const indexes = await Jobs.collection.indexes();
      expect(indexes).toContainEqual(expect.objectContaining({ key: { finishedAt: 1 }, expireAfterSeconds: 604_800 }));
      expect(indexes).toContainEqual(expect.objectContaining({ key: { status: 1, nextAttemptAt: 1 } }));
      await post([event('sig-new')]);
      const job = await Jobs.findOne().lean();
      expect(job).toMatchObject({ finishedAt: null, error: null });
      expect(job?.nextAttemptAt).toBeInstanceOf(Date);
    });

    it('one valid event → 200 { accepted: 1, duplicates: 0 } and one pending job', async () => {
      const sent = event('sig-1');
      const res = await post([sent]);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ accepted: 1, duplicates: 0 });
      const jobs = await Jobs.find().lean();
      expect(jobs).toHaveLength(1);
      expect(jobs[0]).toMatchObject({ kind: 'walletEvent', signature: 'sig-1', status: 'pending', attempts: 0 });
      expect(jobs[0]?.createdAt).toBeInstanceOf(Date);
      expect(jobs[0]?.payload).toEqual(sent); // the validated event, as plain data
    });

    it('the same event sent twice → one job; the second answer says it was a duplicate', async () => {
      expect((await post([event('sig-twice')])).body).toEqual({ accepted: 1, duplicates: 0 });
      const second = await post([event('sig-twice', 999)]);
      expect(second.status).toBe(200); // Helius must never be told to retry a duplicate
      expect(second.body).toEqual({ accepted: 0, duplicates: 1 });
      expect(await Jobs.countDocuments()).toBe(1);
      expect((await Jobs.findOne().lean())?.payload).toMatchObject({ accountData: [{ nativeBalanceChange: -1_000_000 }, {}] }); // the first one wins
    });

    it('two events of which one is a duplicate → two jobs in total', async () => {
      await post([event('sig-a')]);
      const res = await post([event('sig-a'), event('sig-b')]);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ accepted: 1, duplicates: 1 });
      expect((await Jobs.find().lean()).map((j) => j.signature).sort()).toEqual(['sig-a', 'sig-b']);
    });

    it('the same signature twice in ONE delivery → one job', async () => {
      const res = await post([event('sig-same'), event('sig-same')]);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ accepted: 1, duplicates: 1 });
      expect(await Jobs.countDocuments()).toBe(1);
    });

    it('the same delivery sent concurrently → still one job per signature', async () => {
      const events = Array.from({ length: 5 }, (_, k) => event(`race-${k}`));
      const answers = await Promise.all([post(events), post(events), post(events)]);
      expect(answers.every((r) => r.status === 200)).toBe(true);
      expect(answers.reduce((n, r) => n + r.body.accepted, 0)).toBe(5);
      expect(await Jobs.countDocuments()).toBe(5);
    });

    it('builds the unique index on `signature` (syncIndexes at boot)', async () => {
      expect(await Jobs.collection.indexes()).toContainEqual(expect.objectContaining({ key: { signature: 1 }, unique: true }));
    });
  });
});
