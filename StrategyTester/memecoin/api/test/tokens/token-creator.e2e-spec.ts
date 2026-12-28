// GET /api/memecoin/tokens/:mint/creator against a real MongoDB (testcontainers).
// Without Docker the whole suite is reported as skipped (see utils/docker.ts).
import { getAddressDecoder } from '@solana/addresses';
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import { mongo, type Model } from 'mongoose';
import request from 'supertest';
import { CreatorReputation } from '../../src/modules/tokens/entities/creator-reputation.entity';
import { Token } from '../../src/modules/tokens/entities/token.entity';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp, type TestApp } from '../utils/test-app';

const { Long } = mongo.BSON;

/** A valid Solana address, distinct for every n. */
const addressOf = (n: number): string => getAddressDecoder().decode(new Uint8Array(32).fill(n));
const PROLIFIC: string = addressOf(100);
const NEWCOMER: string = addressOf(101);
const SHARER: string = addressOf(102);

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the token creator tests cannot run');
}

(docker ? describe : describe.skip)('GET /tokens/:mint/creator, with a database', () => {
  let container: StartedMongoDBContainer;
  let app: INestApplication;
  let Tokens: Model<Token>;
  let Reputations: Model<CreatorReputation>;

  const get = (mint: string) => request(app.getHttpServer()).get(`/api/memecoin/tokens/${mint}/creator`);

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    const testApp: TestApp = await createTestApp(`${container.getConnectionString()}/memecoin?directConnection=true`);
    app = testApp.app;
    await testApp.lifecycle.indexesSynced;
    Tokens = app.get<Model<Token>>(getModelToken(Token.name));
    Reputations = app.get<Model<CreatorReputation>>(getModelToken(CreatorReputation.name));
    // the oldest token of the database is the newcomer's: observedSince is not about the creator
    await Tokens.insertMany([
      { mint: addressOf(1), creator: NEWCOMER, createdAt: new Date('2026-12-01T08:00:00Z') },
      { mint: addressOf(2), creator: PROLIFIC, createdAt: new Date('2026-12-02T08:00:00Z') },
      { mint: addressOf(3), creator: PROLIFIC, createdAt: new Date('2026-12-03T08:00:00Z') },
      { mint: addressOf(4), creator: PROLIFIC, createdAt: new Date('2026-12-04T08:00:00Z') },
      { mint: addressOf(5), creator: SHARER, createdAt: new Date('2026-12-05T08:00:00Z'), xAccount: 'shared' },
      { mint: addressOf(6), creator: SHARER, createdAt: new Date('2026-12-05T08:00:00Z'), xAccount: 'shared' },
      { mint: addressOf(7), creator: addressOf(103), createdAt: new Date('2026-12-05T08:00:00Z'), xAccount: 'shared' },
      { mint: addressOf(8), creator: addressOf(103), createdAt: new Date('2026-12-05T08:00:00Z'), xAccount: 'shared' },
      { mint: addressOf(9), creator: addressOf(104), createdAt: new Date('2026-12-05T08:00:00Z'), xAccount: 'shared' },
      { mint: addressOf(10), creator: addressOf(104), createdAt: new Date('2026-12-05T08:00:00Z'), xAccount: 'alone' },
      { mint: addressOf(11), creator: addressOf(104), createdAt: new Date('2026-12-05T08:00:00Z'), xAccount: null },
    ].map((token) => ({ ...token, name: 'Name', symbol: 'SYM' })));
    // written as the Rust worker does: 64-bit integers, an explicit null for what does not exist
    await Reputations.collection.insertOne({
      _id: PROLIFIC as never, computedAt: new Date('2026-12-04T08:05:00Z'),
      parts: [
        { measure: 'rejected', value: Long.fromNumber(6_666), sample: Long.fromNumber(3), text: 'a' },
        { measure: 'averageScore', value: null, sample: Long.fromNumber(1), text: 'b' },
        { measure: 'earlySales', value: Long.fromNumber(0), sample: Long.fromNumber(3), text: 'c' },
      ],
    });
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  it('serves the count, the start of the observation and the report of the worker', async () => {
    const res = await get(addressOf(3));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      creator: PROLIFIC, knownTokens: 3, observedSince: '2026-12-01T08:00:00.000Z',
      reputation: {
        computedAt: '2026-12-04T08:05:00.000Z',
        parts: [
          { measure: 'rejected', value: 6_666, sample: 3, text: 'a' },
          { measure: 'averageScore', value: null, sample: 1, text: 'b' },
          { measure: 'earlySales', value: 0, sample: 3, text: 'c' },
        ],
      },
      xAccount: null,
    });
  });

  it('answers a null reputation for a creator the worker says nothing of', async () => {
    const res = await get(addressOf(1));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ creator: NEWCOMER, knownTokens: 1, observedSince: '2026-12-01T08:00:00.000Z', reputation: null, xAccount: null });
  });

  it('counts the other creators who name the same X account, and their tokens, never the creator itself', async () => {
    expect((await get(addressOf(5))).body.xAccount).toEqual({ handle: 'shared', otherCreators: 2, otherTokens: 3 });
    expect((await get(addressOf(9))).body.xAccount).toEqual({ handle: 'shared', otherCreators: 2, otherTokens: 4 });
    expect((await get(addressOf(10))).body.xAccount).toEqual({ handle: 'alone', otherCreators: 0, otherTokens: 0 });
  });

  it('answers a null account when the metadata name nobody', async () => {
    expect((await get(addressOf(11))).body.xAccount).toBeNull();
  });

  it('never writes an account the worker has not read: absent is not null', async () => {
    expect(await Tokens.collection.countDocuments({ xAccount: { $exists: false } })).toBe(4);
  });

  it('answers 404 on an unknown mint and 400 on what is not an address', async () => {
    expect((await get(addressOf(250))).status).toBe(404);
    expect((await get('not-an-address')).status).toBe(400);
  });

  it('gives the worker the collection and the index it reads', async () => {
    // mirror of `CREATOR_REPUTATIONS_COLLECTION` (crates/worker/src/repositories/indexes.rs)
    expect(Reputations.collection.name).toBe('creatorreputations');
    expect(await Tokens.collection.indexes()).toContainEqual(expect.objectContaining({ key: { creator: 1, createdAt: -1 } }));
    expect(await Tokens.collection.indexes()).toContainEqual(expect.objectContaining({ key: { xAccount: 1, creator: 1 } }));
  });
});
