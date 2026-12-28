// GET /api/memecoin/market/hype against a real MongoDB (testcontainers).
// Without Docker the whole suite is reported as skipped (see utils/docker.ts).
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import { mongo, type Model } from 'mongoose';
import request from 'supertest';
import { HYPE_MEASURES } from '../../src/interfaces/memecoin.types';
import { MarketHype } from '../../src/modules/market/entities/market-hype.entity';
import { TokenAssessment } from '../../src/modules/tokens/entities/token-assessment.entity';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp, type TestApp } from '../utils/test-app';

const HYPE_URL = '/api/memecoin/market/hype';
const { Long } = mongo.BSON;

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the market tests cannot run');
}

(docker ? describe : describe.skip)('GET /market/hype, with a database', () => {
  let container: StartedMongoDBContainer;
  let app: INestApplication;
  let Hypes: Model<MarketHype>;

  const get = () => request(app.getHttpServer()).get(HYPE_URL);
  /** Writes what the Rust worker writes: 64-bit integers, an explicit null for what does not exist. */
  const store = (hype: object) => Hypes.collection.replaceOne({ _id: 'current' as never }, hype, { upsert: true });

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    const testApp: TestApp = await createTestApp(`${container.getConnectionString()}/memecoin?directConnection=true`);
    app = testApp.app;
    await testApp.lifecycle.indexesSynced;
    Hypes = app.get<Model<MarketHype>>(getModelToken(MarketHype.name));
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop();
  });

  it('answers 404 problem+json before the first report', async () => {
    const res = await get();
    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
  });

  it('serves the report of the worker: numbers, null for a ratio that does not exist, no internal field', async () => {
    await store({
      computedAt: new Date('2026-12-28T10:00:00Z'), score: Long.fromNumber(33),
      parts: [
        { measure: 'solPrice', points: Long.fromNumber(33), max: Long.fromNumber(40), ratioBps: Long.fromNumber(11_000), text: 'a' },
        { measure: 'creations', points: Long.fromNumber(0), max: Long.fromNumber(30), ratioBps: null, text: 'b' },
      ],
    });
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      computedAt: '2026-12-28T10:00:00.000Z', score: 33,
      parts: [
        { measure: 'solPrice', points: 33, max: 40, ratioBps: 11_000, text: 'a' },
        { measure: 'creations', points: 0, max: 30, ratioBps: null, text: 'b' },
      ],
    });
  });

  it('keeps "no score yet" apart from a score of 0', async () => {
    const hype = { computedAt: new Date('2026-12-28T10:00:00Z'), parts: [] };
    await store({ ...hype, score: null });
    expect(((await get()).body as { score: unknown }).score).toBeNull();
    await store({ ...hype, score: Long.fromNumber(0) });
    expect(((await get()).body as { score: unknown }).score).toBe(0);
  });

  it('names the measures the worker writes', () => {
    // mirror of `HypePartDoc` (crates/worker/src/models/market_hype.rs)
    expect(HYPE_MEASURES).toEqual(['solPrice', 'creations', 'tokenVolume']);
  });

  it('gives the worker an index on the final verdicts, newest first', async () => {
    const Assessments: Model<TokenAssessment> = app.get(getModelToken(TokenAssessment.name));
    expect(await Assessments.collection.indexes()).toContainEqual(
      expect.objectContaining({ key: { evaluatedAt: -1 }, partialFilterExpression: { isFinal: true } }),
    );
  });
});
