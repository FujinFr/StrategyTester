// GET /api/memecoin/wallet-trades against a real MongoDB (testcontainers).
// The trades are inserted through the driver, as the Rust worker writes them (models/wallet_trade.rs).
import { getAddressDecoder } from '@solana/addresses';
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import { Types, type Model } from 'mongoose';
import request from 'supertest';
import { descendingAfter } from '../../src/common/pagination/utils/cursor.utils';
import { TokenAssessment } from '../../src/modules/tokens/entities/token-assessment.entity';
import { Token } from '../../src/modules/tokens/entities/token.entity';
import { TweetVerification } from '../../src/modules/tweets/entities/tweet-verification.entity';
import { WalletTrade } from '../../src/modules/wallets/entities/wallet-trade.entity';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp, type TestApp } from '../utils/test-app';

const URL = '/api/memecoin/wallet-trades';
const T0: number = Date.parse('2026-12-24T10:00:00Z');
const addressOf = (n: number): string => getAddressDecoder().decode(new Uint8Array(32).fill(n));
const [KNOWN, UNKNOWN, WALLET]: string[] = [addressOf(1), addressOf(2), addressOf(3)];

interface PageBody { items: Array<{ signature: string }>; nextCursor: string | null }

const purchase = (signature: string, minute: number, mint: string) => ({
  wallet: WALLET, signature, kind: 'buy', reason: null, mint, tokenAmount: Types.Decimal128.fromString('18446744073709551615'), tokenDecimals: 6,
  paidLamports: Types.Decimal128.fromString('9007199254740993'), paidStableUnits: null, tradedAt: new Date(T0 + minute * 60_000), detectedAt: new Date(T0 + minute * 60_000 + 900),
});

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the wallet trade tests cannot run');
}

(docker ? describe : describe.skip)('GET /wallet-trades, with a database', () => {
  let container: StartedMongoDBContainer;
  let app: INestApplication;
  let Trades: Model<WalletTrade>;

  const get = (query: string) => request(app.getHttpServer()).get(`${URL}${query}`);

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    const testApp: TestApp = await createTestApp(`${container.getConnectionString()}/memecoin?directConnection=true`);
    app = testApp.app;
    await testApp.lifecycle.indexesSynced;
    Trades = app.get<Model<WalletTrade>>(getModelToken(WalletTrade.name));
    await Trades.collection.insertMany([
      purchase('oldest', 0, UNKNOWN!),
      purchase('same-minute-1', 1, KNOWN!),
      purchase('same-minute-2', 1, KNOWN!),
      { ...purchase('doubtful', 2, KNOWN!), kind: 'unclassified', reason: 'plusieurs tokens reçus à la fois', mint: null, tokenAmount: null, tokenDecimals: null, paidLamports: null },
    ]);
    await app.get<Model<Token>>(getModelToken(Token.name)).insertMany([
      { mint: KNOWN, name: 'Known', symbol: 'KNW', creator: addressOf(9), createdAt: new Date(T0), status: 'rejected' },
    ]);
    await app.get<Model<TokenAssessment>>(getModelToken(TokenAssessment.name)).collection.insertOne({
      mint: KNOWN, evaluatedAt: new Date(T0), isFinal: true, status: 'rejected', reasons: ['âge : 5 s (60 s au moins)'], score: null, measures: {},
    });
    const tweet = { account: 'jack', mint: KNOWN, status: 'done', nextAttemptAt: new Date(T0) };
    await app.get<Model<TweetVerification>>(getModelToken(TweetVerification.name)).insertMany([
      { ...tweet, tweetId: '1', requestedAt: new Date(T0), verdict: 'doubtful' },
      { ...tweet, tweetId: '2', requestedAt: new Date(T0 + 1), verdict: 'authentic' },
      { ...tweet, tweetId: '3', requestedAt: new Date(T0 + 2), status: 'pending', verdict: null },
      { ...tweet, tweetId: '4', requestedAt: new Date(T0 + 3), verdict: 'fake_or_deleted', mint: null },
    ]);
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop().catch(() => undefined);
  }, 30_000);

  it('allows one trade per transaction and wallet (the worker waits for this index at its start)', async () => {
    expect(await Trades.collection.indexes()).toContainEqual(expect.objectContaining({ key: { signature: 1, wallet: 1 }, unique: true }));
  });

  it('walks the trades, newest first, without a duplicate or a hole', async () => {
    const served: string[] = [];
    let cursor: string | null = null;
    do {
      const res = await get(`?limit=1${cursor === null ? '' : `&cursor=${cursor}`}`);
      expect(res.status).toBe(200);
      const body = res.body as PageBody;
      served.push(...body.items.map((item) => item.signature));
      cursor = body.nextCursor;
    } while (cursor !== null && served.length < 20);
    expect(served).toEqual(['doubtful', 'same-minute-2', 'same-minute-1', 'oldest']);
  });

  it('serves a purchase with exact amounts and what is known of its token', async () => {
    const { items } = (await get('')).body as PageBody;
    expect(items[1]).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/) as string, wallet: WALLET, signature: 'same-minute-2', kind: 'buy', reason: null, mint: KNOWN, symbol: 'KNW',
      tokenAmount: '18446744073709551615', tokenDecimals: 6, paidLamports: '9007199254740993', paidStableUnits: null, tradedAt: '2026-12-24T10:01:00.000Z',
      assessment: { status: 'rejected', score: null, evaluatedAt: '2026-12-24T10:00:00.000Z' }, tweetVerdicts: ['authentic', 'doubtful'],
    });
  });

  it('serves a trade nothing is known about: token never seen, or not even a token', async () => {
    const { items } = (await get('')).body as PageBody;
    const nothing = { symbol: null, assessment: null, tweetVerdicts: [] };
    expect(items[3]).toMatchObject({ signature: 'oldest', mint: UNKNOWN, ...nothing });
    expect(items[0]).toMatchObject({ kind: 'unclassified', reason: 'plusieurs tokens reçus à la fois', mint: null, tokenAmount: null, paidLamports: null, ...nothing });
  });

  it.each(['?cursor=x', '?limit=0', '?limit=x'])('answers 400 on %s', async (query) => {
    expect((await get(query)).status).toBe(400);
  });

  it.each([
    ['first page', {}],
    ['next page', descendingAfter('tradedAt', { at: new Date(T0 + 60_000), id: new Types.ObjectId() })],
  ])('reads the %s from the index, without sorting', async (_page, filter) => {
    const plan = await Trades.find(filter).sort({ tradedAt: -1, _id: -1 }).limit(2).explain('queryPlanner');
    const winning = JSON.stringify((plan as unknown as { queryPlanner: { winningPlan: unknown } }).queryPlanner.winningPlan);
    expect(winning).toContain('tradedAt_-1__id_-1');
    expect(winning).not.toMatch(/"SORT"|COLLSCAN/);
  });
});
