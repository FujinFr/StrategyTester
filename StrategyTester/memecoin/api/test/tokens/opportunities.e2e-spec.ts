// GET /api/memecoin/opportunities, and the verdict in GET /tokens/:mint, against a real MongoDB (testcontainers).
// The verdicts are inserted through the driver, as the Rust worker writes them (models/assessment.rs).
import { getAddressDecoder } from '@solana/addresses';
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import { Types, type Model } from 'mongoose';
import request from 'supertest';
import { descendingAfter } from '../../src/common/pagination/utils/cursor.utils';
import { TokenAssessment } from '../../src/modules/tokens/entities/token-assessment.entity';
import { Token } from '../../src/modules/tokens/entities/token.entity';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp, type TestApp } from '../utils/test-app';

const URL = '/api/memecoin/opportunities';
const T0: number = Date.parse('2026-12-24T10:00:00Z');
const mintOf = (n: number): string => getAddressDecoder().decode(new Uint8Array(32).fill(n));

interface PageBody { items: Array<{ mint: string; assessment: Record<string, unknown> }>; nextCursor: string | null }

/** Token n: judged at minute n / 2 (so two by two at the same instant), score 10 × n; no score when n is a multiple of 4. */
function verdictOf(n: number) {
  const part = { points: 1, max: 25 };
  const isStopped: boolean = n % 4 === 0;
  return {
    mint: mintOf(n),
    evaluatedAt: new Date(T0 + Math.floor(n / 2) * 60_000),
    isFinal: false,
    status: isStopped ? 'rejected' : 'watched',
    reasons: isStopped ? ['part du créateur : 30 % (10 % au plus)'] : [],
    score: isStopped ? null : {
      total: n * 10, uncappedTotal: n * 10, security: part, exit: part, activity: part, distribution: part,
      positives: [], risks: [{ text: 'un risque', isCritical: false }], missing: [], confidence: 'medium', coverageBps: 7_000,
    },
    measures: {
      realSolLamports: Types.Decimal128.fromString('9007199254740993'), volumeLamports: null, trades: 12, distinctBuyers: 8,
      distinctSellers: 2, creatorShareBps: 100, creatorSoldBps: null, earlyBuyShareBps: 300, top10ShareBps: 1_500, roundTripShareBps: null,
    },
  };
}

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the opportunities tests cannot run');
}

(docker ? describe : describe.skip)('GET /opportunities, with a database', () => {
  let container: StartedMongoDBContainer;
  let app: INestApplication;
  let Assessments: Model<TokenAssessment>;

  const get = (url: string) => request(app.getHttpServer()).get(url);
  const mintsOf = (body: PageBody): string[] => body.items.map((item) => item.mint);

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    const testApp: TestApp = await createTestApp(`${container.getConnectionString()}/memecoin?directConnection=true`);
    app = testApp.app;
    await testApp.lifecycle.indexesSynced;
    Assessments = app.get<Model<TokenAssessment>>(getModelToken(TokenAssessment.name));
    const numbers = [1, 2, 3, 4, 5, 6, 7, 8];
    await app.get<Model<Token>>(getModelToken(Token.name)).insertMany(numbers.map((n) => ({
      mint: mintOf(n), name: `Token ${n}`, symbol: `T${n}`, creator: mintOf(100), createdAt: new Date(T0), status: 'watched', isMayhem: n === 7 ? true : null, xAccount: n === 7 ? 'ada' : null,
    })));
    await Assessments.collection.insertMany(numbers.map(verdictOf));
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop().catch(() => undefined);
  }, 30_000);

  it('allows one verdict per token (the worker waits for this index at its start)', async () => {
    expect(await Assessments.collection.indexes()).toContainEqual(expect.objectContaining({ key: { mint: 1 }, unique: true }));
  });

  it('walks the scored tokens, latest verdict first, without a duplicate or a hole', async () => {
    const served: string[] = [];
    let cursor: string | null = null;
    do {
      const res = await get(`${URL}?limit=1${cursor === null ? '' : `&cursor=${cursor}`}`);
      expect(res.status).toBe(200);
      served.push(...mintsOf(res.body as PageBody));
      cursor = (res.body as PageBody).nextCursor;
    } while (cursor !== null && served.length < 20);
    expect(served).toEqual([7, 6, 5, 3, 2, 1].map(mintOf));
  });

  it('keeps the tokens with at least the asked score', async () => {
    expect(mintsOf((await get(`${URL}?minScore=50`)).body as PageBody)).toEqual([7, 6, 5].map(mintOf));
  });

  it('serves the token and its verdict, amounts as exact text', async () => {
    const [item] = ((await get(`${URL}?limit=1`)).body as PageBody).items;
    expect(item).toMatchObject({ mint: mintOf(7), isMayhem: true, xHandle: 'ada', name: 'Token 7' });
    expect(item!.assessment).toEqual({
      ...verdictOf(7), mint: undefined, evaluatedAt: '2026-12-24T10:03:00.000Z',
      measures: { ...verdictOf(7).measures, realSolLamports: '9007199254740993' },
    });
  });

  it.each(['minScore=-1', 'minScore=101', 'minScore=1.5', 'minScore=x', 'cursor=x', 'limit=0'])('answers 400 on %s', async (query) => {
    expect((await get(`${URL}?${query}`)).status).toBe(400);
  });

  it('gives the verdict with the detail of a token, also when it has no score', async () => {
    const res = await get(`/api/memecoin/tokens/${mintOf(4)}`);
    expect(res.body).toMatchObject({ assessment: { status: 'rejected', score: null, reasons: ['part du créateur : 30 % (10 % au plus)'] } });
  });

  it('a measure absent from the document is served as null', async () => {
    const { volumeLamports, trades, ...measures } = verdictOf(4).measures;
    void [volumeLamports, trades];
    await Assessments.collection.updateOne({ mint: mintOf(4) }, { $set: { measures } });
    const res = await get(`/api/memecoin/tokens/${mintOf(4)}`);
    expect(res.body).toMatchObject({ assessment: { measures: { volumeLamports: null, trades: null } } });
  });

  it.each([
    ['first page', {}],
    ['next page', descendingAfter('evaluatedAt', { at: new Date(T0 + 120_000), id: new Types.ObjectId() })],
  ])('reads the %s from the partial index, without sorting', async (_page, after) => {
    const plan = await Assessments.find({ 'score.total': { $gte: 50 }, ...after }).sort({ evaluatedAt: -1, _id: -1 }).limit(2).explain('queryPlanner');
    const winning = JSON.stringify((plan as unknown as { queryPlanner: { winningPlan: unknown } }).queryPlanner.winningPlan);
    expect(winning).toContain('evaluatedAt_-1__id_-1');
    expect(winning).not.toMatch(/"SORT"|COLLSCAN/);
  });
});
