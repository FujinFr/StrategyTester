// GET /api/memecoin/market/hype and /market/metas against a real MongoDB (testcontainers).
// Without Docker the whole suite is reported as skipped (see utils/docker.ts).
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import { mongo, Types, type Model } from 'mongoose';
import request from 'supertest';
import { MarketHype } from '../../src/modules/market/entities/market-hype.entity';
import { TokenAssessment } from '../../src/modules/tokens/entities/token-assessment.entity';
import { Token } from '../../src/modules/tokens/entities/token.entity';
import { DOUBLED_PRICE_LAMPORTS } from '../../src/modules/market/interfaces/metas.interface';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp, type TestApp } from '../utils/test-app';

const HYPE_URL = '/api/memecoin/market/hype';
const METAS_URL = '/api/memecoin/market/metas';
const { Long } = mongo.BSON;

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the market tests cannot run');
}

(docker ? describe : describe.skip)('GET /market, with a database', () => {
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

  afterEach(() => Hypes.collection.deleteMany({}));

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

  it('lives in the collection the worker writes to', () => {
    // mirror of `MARKET_HYPES_COLLECTION` (crates/worker/src/repositories/indexes.rs)
    expect(Hypes.collection.name).toBe('markethypes');
  });

  describe('GET /market/metas', () => {
    const HOUR = 3_600_000;
    let now: number;

    const storeToken = async (mint: string, name: string, ageHours: number, realSol?: bigint | null, isFinal = true) => {
      await app.get<Model<Token>>(getModelToken(Token.name)).collection.insertOne({
        mint, name, symbol: 'S', creator: `creator-${mint}`, createdAt: new Date(now - ageHours * HOUR), status: 'watched',
      });
      if (realSol === undefined) return;
      await app.get<Model<TokenAssessment>>(getModelToken(TokenAssessment.name)).collection.insertOne({
        mint, isFinal, evaluatedAt: new Date(now - ageHours * HOUR + 180_000),
        measures: { realSolLamports: realSol === null ? null : Types.Decimal128.fromString(realSol.toString()) },
      });
    };

    it('counts the themes of the window, what pumped in them, and keeps the answer a few minutes', async () => {
      now = Date.now();
      await storeToken('a', 'Frog One', 2, DOUBLED_PRICE_LAMPORTS);
      await storeToken('b', 'Frog Two', 3, DOUBLED_PRICE_LAMPORTS - 1n);
      await storeToken('c', 'frog', 4, null);
      await storeToken('d', 'Frog not final', 5, 80_000_000_000n, false);
      await storeToken('e', 'Frog of yesterday', 25, 80_000_000_000n);
      const res = await request(app.getHttpServer()).get(METAS_URL).query({ hours: 6 });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        computedAt: expect.stringMatching(/Z$/), hours: 6, tokens: 4,
        metas: [{
          word: 'frog', tokens: 4, creators: 4, judged: 2, pumped: 1,
          examples: [{ mint: 'a', name: 'Frog One', symbol: 'S' }, { mint: 'b', name: 'Frog Two', symbol: 'S' }, { mint: 'c', name: 'frog', symbol: 'S' }],
        }],
      });

      await storeToken('f', 'Frog late', 1);
      const again = await request(app.getHttpServer()).get(METAS_URL).query({ hours: 6 });
      expect((again.body as { computedAt: string }).computedAt).toBe((res.body as { computedAt: string }).computedAt);
      const day = await request(app.getHttpServer()).get(METAS_URL);
      expect(day.body).toMatchObject({ hours: 24, tokens: 5 });
    });

    it.each(['0', '48', 'x', '1.5'])('answers 400 to hours=%s', async (hours) => {
      expect((await request(app.getHttpServer()).get(METAS_URL).query({ hours })).status).toBe(400);
    });
  });

  it('gives the worker an index on the final verdicts, newest first', async () => {
    const Assessments: Model<TokenAssessment> = app.get(getModelToken(TokenAssessment.name));
    expect(await Assessments.collection.indexes()).toContainEqual(
      expect.objectContaining({ key: { evaluatedAt: -1 }, partialFilterExpression: { isFinal: true } }),
    );
  });
});
