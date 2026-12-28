// The Mongoose entities and GET /api/memecoin/health against a real MongoDB (testcontainers).
// Without Docker the whole suite is reported as skipped (see utils/docker.ts).
// MongoDB: https://node.testcontainers.org/modules/mongodb/
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import type { Model, Types } from 'mongoose';
import request from 'supertest';
import { CurveSnapshot } from '../../src/modules/tokens/entities/curve-snapshot.entity';
import { Token } from '../../src/modules/tokens/entities/token.entity';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp, type TestApp } from '../utils/test-app';

const HEALTH_URL = '/api/memecoin/health';
const U64_MAX = '18446744073709551615';

const newToken = (mint: string) => ({ mint, name: 'Name', symbol: 'SYM', creator: 'Creator1', createdAt: new Date() });

function newSnapshot(token: Types.ObjectId, capturedAt: Date, reserve: string = '1') {
  return {
    token,
    capturedAt,
    virtualSolReserves: reserve,
    virtualTokenReserves: reserve,
    realSolReserves: reserve,
    realTokenReserves: reserve,
    isCurveComplete: false,
  };
}

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the database tests cannot run');
}

(docker ? describe : describe.skip)('entities and /health, with a database', () => {
  let container: StartedMongoDBContainer;
  let app: INestApplication;
  let Tokens: Model<Token>;
  let Snapshots: Model<CurveSnapshot>;

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    // directConnection: the container is a one-node replica set that advertises its internal host name
    const testApp: TestApp = await createTestApp(`${container.getConnectionString()}/memecoin?directConnection=true`);
    app = testApp.app;
    await testApp.lifecycle.indexesSynced; // the app builds its own indexes at boot
    Tokens = app.get<Model<Token>>(getModelToken(Token.name));
    Snapshots = app.get<Model<CurveSnapshot>>(getModelToken(CurveSnapshot.name));
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop().catch(() => undefined); // already stopped by the last test
  }, 30_000); // closing against a stopped database waits for the 5 s server selection timeout

  it('builds the unique indexes from the entities (syncIndexes at boot)', async () => {
    const tokenIndexes = await Tokens.collection.indexes();
    const snapshotIndexes = await Snapshots.collection.indexes();
    expect(tokenIndexes).toContainEqual(expect.objectContaining({ key: { mint: 1 }, unique: true }));
    expect(snapshotIndexes).toContainEqual(expect.objectContaining({ key: { token: 1, capturedAt: 1 }, unique: true }));
    expect(snapshotIndexes).toContainEqual(expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }));
  });

  it('gives a new token an _id and the default status "watched"', async () => {
    const token = await Tokens.create(newToken('MintDefaults'));
    expect(token._id).toBeDefined();
    expect(token.status).toBe('watched');
    const stored = await Tokens.findById(token._id).lean();
    expect(stored?.status).toBe('watched');
  });

  it('refuses a duplicate mint and an unknown status', async () => {
    await Tokens.create(newToken('MintDuplicate'));
    await expect(Tokens.create(newToken('MintDuplicate'))).rejects.toThrow(/E11000/);
    await expect(Tokens.create({ ...newToken('MintBadStatus'), status: 'moon' } as never)).rejects.toThrow(/status/);
  });

  it('refuses a second snapshot of the same token at the same capturedAt', async () => {
    const token = await Tokens.create(newToken('MintSnapshots'));
    const capturedAt = new Date('2026-12-10T12:00:00Z');
    await Snapshots.create(newSnapshot(token._id, capturedAt));
    await expect(Snapshots.create(newSnapshot(token._id, capturedAt))).rejects.toThrow(/E11000/);
    await Snapshots.create(newSnapshot(token._id, new Date('2026-12-10T12:00:01Z'))); // another instant is fine
    expect(await Snapshots.countDocuments({ token: token._id })).toBe(2);
  });

  it('reads reserves back exactly, up to u64 max', async () => {
    const token = await Tokens.create(newToken('MintU64'));
    const created = await Snapshots.create(newSnapshot(token._id, new Date('2026-12-10T13:00:00Z'), U64_MAX));
    const stored = await Snapshots.findById(created._id).lean();
    expect(stored?.virtualSolReserves.toString()).toBe(U64_MAX);
    expect(stored?.realTokenReserves.toString()).toBe(U64_MAX);
    // a double could not hold it: this is the value it would have been rounded to
    expect(String(Number(U64_MAX))).not.toBe(U64_MAX);
  });

  it('answers 200 { ok: true, db: "up" } when the database answers', async () => {
    const res = await request(app.getHttpServer()).get(HEALTH_URL);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, db: 'up' });
  });

  // last on purpose: it stops the container
  it('answers 503 { ok: false, db: "down" } once the database is stopped', async () => {
    await container.stop();
    const res = await request(app.getHttpServer()).get(HEALTH_URL);
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ ok: false, db: 'down' });
  }, 30_000);
});
