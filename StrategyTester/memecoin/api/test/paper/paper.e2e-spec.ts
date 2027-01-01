// GET /api/memecoin/positions, /positions/:id, /portfolio and /performance against a real MongoDB (testcontainers).
// Without Docker the whole suite is reported as skipped (see utils/docker.ts).
import { getAddressDecoder } from '@solana/addresses';
import type { INestApplication } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import { mongo, Types, type Connection, type Model } from 'mongoose';
import request from 'supertest';
import { POSITION_STATUSES, type PaperStrategy, type PositionStatus } from '../../src/interfaces/memecoin.types';
import { PaperPerformance } from '../../src/modules/paper/entities/paper-performance.entity';
import { PaperPosition } from '../../src/modules/paper/entities/paper-position.entity';
import { PaperTrade } from '../../src/modules/paper/entities/paper-trade.entity';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp, type TestApp } from '../utils/test-app';

const POSITIONS_URL = '/api/memecoin/positions';
const PORTFOLIO_URL = '/api/memecoin/portfolio';
const PERFORMANCE_URL = '/api/memecoin/performance';
const U64_MAX = '18446744073709551615';
const ABOVE_2_POW_53 = '9007199254740993'; // the first integer a JS number cannot hold
const HOUR_MS = 3_600_000;
/** Simulated delay between the signal and the entry. */
const LATENCY_MS = 5_000;
const T0: number = Date.parse('2026-12-01T00:00:00Z');
const BULK = 300; // older positions, all unevaluable: enough rows for the query plan to mean something

/** A valid Solana address, distinct for every n (32 bytes filled with n, base58-encoded). */
const mintOf = (n: number): string => getAddressDecoder().decode(new Uint8Array(32).fill(n));

/** The positions of the filtered strategy: newer than every other one, +5 realized. */
const FILTERED = [
  { mint: mintOf(210), status: 'open' as const, entrySolLamports: '100' },
  { mint: mintOf(211), status: 'closed' as const, entrySolLamports: '100', exitSolLamports: '105', exitReason: 'takeProfit' as const },
].map((position, n) => ({
  ...position, strategy: 'filtered' as const, openedAt: new Date(T0 + (20 + n) * HOUR_MS),
  signalAt: new Date(T0 + (20 + n) * HOUR_MS - LATENCY_MS), tokensQty: '1', decisionReasons: ['filtered'],
}));

interface PageBody { items: Array<Record<string, unknown>>; nextCursor: string | null }
interface Fixture { _id: Types.ObjectId; mint: string; status: PositionStatus; openedAt: Date }

const { Long } = mongo.BSON;

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the paper tests cannot run');
}

(docker ? describe : describe.skip)('GET /positions, /positions/:id, /portfolio, with a database', () => {
  let container: StartedMongoDBContainer;
  let app: INestApplication;
  let Positions: Model<PaperPosition>;
  let Trades: Model<PaperTrade>;
  /** What the list must return, in order: openedAt descending, then _id descending. */
  let expectedOrder: Fixture[];
  let positionWithTrades: Fixture;
  let positionWithoutTrade: Fixture;
  let mongoUri: string;

  const get = (url: string) => request(app.getHttpServer()).get(url);

  /** Follows nextCursor until it is null; returns every page. */
  async function allPages(query: string): Promise<PageBody[]> {
    const pages: PageBody[] = [];
    let cursor: string | null = null;
    do {
      const res = await get(`${query}${cursor ? `&cursor=${cursor}` : ''}`);
      expect(res.status).toBe(200);
      pages.push(res.body as PageBody);
      cursor = (res.body as PageBody).nextCursor;
    } while (cursor !== null && pages.length < 100);
    return pages;
  }

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    mongoUri = `${container.getConnectionString()}/memecoin?directConnection=true`;
    const testApp: TestApp = await createTestApp(mongoUri);
    app = testApp.app;
    await testApp.lifecycle.indexesSynced;
    Positions = app.get<Model<PaperPosition>>(getModelToken(PaperPosition.name));
    Trades = app.get<Model<PaperTrade>>(getModelToken(PaperTrade.name));

    // 27 positions in groups of 4 sharing the SAME openedAt: with limit 10 and 5 the page boundaries fall inside a
    // group (checked below), so only the _id tie-break keeps the pages free of duplicates and holes.
    //  i % 3 = 0 open · 1 closed (entry 100, exit 110: +10 each) · 2 unevaluable (carries an exit amount on purpose:
    //  it must never reach the PnL). The last two are closed with amounts no JS number can hold:
    //  entry 1 → exit U64_MAX (+18446744073709551614) and entry 2^53+1 → exit 2^53 (-1).
    const docs = Array.from({ length: 27 }, (_, i) => {
      const status: PositionStatus = i >= 25 ? 'closed' : POSITION_STATUSES[i % 3]!;
      const base = {
        mint: mintOf(i + 1),
        // one in two was written before the strategies had a name: both belong to the baseline
        ...(i % 2 === 0 ? { strategy: 'baseline' as const } : {}),
        status,
        openedAt: new Date(T0 + Math.floor(i / 4) * HOUR_MS),
        signalAt: new Date(T0 + Math.floor(i / 4) * HOUR_MS - LATENCY_MS),
        entrySolLamports: '100',
        tokensQty: '1000000',
        decisionReasons: ['score above threshold', `fixture ${i}`],
      };
      if (i === 25) return { ...base, entrySolLamports: '1', exitSolLamports: U64_MAX, closedAt: new Date(T0 + 7 * HOUR_MS), exitReason: 'takeProfit' };
      if (i === 26) return { ...base, entrySolLamports: ABOVE_2_POW_53, exitSolLamports: '9007199254740992', closedAt: new Date(T0 + 7 * HOUR_MS), exitReason: 'stopLoss' };
      if (status === 'closed') return { ...base, exitSolLamports: '110', closedAt: new Date(T0 + 8 * HOUR_MS), exitReason: 'maxDuration' };
      if (status === 'unevaluable') return { ...base, exitSolLamports: U64_MAX, exitReason: 'unevaluable', unevaluableReason: 'staleCurve' };
      return base;
    });
    const bulk = Array.from({ length: BULK }, (_, m) => ({
      mint: mintOf(200), status: 'unevaluable' as const, openedAt: new Date(T0 - (m + 1) * 60_000),
      signalAt: new Date(T0 - (m + 1) * 60_000 - LATENCY_MS),
      entrySolLamports: '1', tokensQty: '1', decisionReasons: ['bulk'], exitReason: 'unevaluable' as const,
    }));
    const created = await Positions.insertMany([...docs, ...bulk]);
    // of the other strategy: must never show up in a question about the baseline, the default one
    await Positions.insertMany(FILTERED);
    expectedOrder = created
      .map((p) => ({ _id: p._id as Types.ObjectId, mint: p.mint, status: p.status, openedAt: p.openedAt }))
      .sort((a, b) => b.openedAt.getTime() - a.openedAt.getTime() || (a._id.toHexString() < b._id.toHexString() ? 1 : -1));

    // position 25 (closed, huge amounts): a buy and a sell inserted out of order; position 2 (open): none
    positionWithTrades = { _id: created[25]!._id as Types.ObjectId, mint: created[25]!.mint, status: 'closed', openedAt: created[25]!.openedAt };
    positionWithoutTrade = { _id: created[0]!._id as Types.ObjectId, mint: created[0]!.mint, status: 'open', openedAt: created[0]!.openedAt };
    await Trades.insertMany([
      { positionId: positionWithTrades._id, side: 'sell', at: new Date(T0 + 7 * HOUR_MS), solLamports: U64_MAX, tokens: '1000000',
        curveSnapshotAt: new Date(T0 + 7 * HOUR_MS - 4000), reasons: ['take profit reached'] },
      { positionId: positionWithTrades._id, side: 'buy', at: new Date(T0 + 6 * HOUR_MS), solLamports: '1', tokens: ABOVE_2_POW_53,
        curveSnapshotAt: new Date(T0 + 6 * HOUR_MS - 5000), reasons: ['score above threshold', 'filters passed'] },
      // another position's trade: must never leak into the detail above
      { positionId: created[1]!._id, side: 'buy', at: new Date(T0 + 6 * HOUR_MS), solLamports: '100', tokens: '1',
        curveSnapshotAt: new Date(T0 + 6 * HOUR_MS), reasons: ['other'] },
    ]);
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop().catch(() => undefined);
  }, 30_000);

  it('declares and builds the keyset indexes of the list and the trade lookup (syncIndexes at boot)', async () => {
    const positionIndexes = await Positions.collection.indexes();
    expect(positionIndexes).toContainEqual(expect.objectContaining({ key: { strategy: 1, openedAt: -1, _id: -1 } }));
    expect(positionIndexes).toContainEqual(expect.objectContaining({ key: { strategy: 1, status: 1, openedAt: -1, _id: -1 } }));
    expect(positionIndexes).toContainEqual(expect.objectContaining({ key: { mint: 1, signalAt: 1 }, unique: true }));
    const tradeIndexes = await Trades.collection.indexes();
    expect(tradeIndexes).toContainEqual(expect.objectContaining({ key: { positionId: 1, at: 1, _id: 1 } }));
    expect(tradeIndexes).toContainEqual(expect.objectContaining({ key: { positionId: 1, side: 1 }, unique: true }));
  });

  describe('GET /positions', () => {
    it('has a fixture whose page boundaries cut a group of equal openedAt (limit 10 and 5)', () => {
      for (const limit of [10, 5]) {
        const cutAt: number[] = [];
        for (let boundary = limit; boundary < 27; boundary += limit) {
          if (expectedOrder[boundary - 1]!.openedAt.getTime() === expectedOrder[boundary]!.openedAt.getTime()) cutAt.push(boundary);
        }
        expect([limit, cutAt.length > 0]).toEqual([limit, true]);
      }
    });

    it('walks every page, newest first, without a duplicate or a hole', async () => {
      for (const limit of [10, 7]) {
        const pages = await allPages(`${POSITIONS_URL}?limit=${limit}`);
        const ids: unknown[] = pages.flatMap((page) => page.items.map((item) => item.id));
        expect(ids).toEqual(expectedOrder.map((p) => p._id.toHexString()));
        expect(new Set(ids).size).toBe(27 + BULK);
        expect(pages.at(-1)!.nextCursor).toBeNull();
      }
    });

    it('has no extra empty page when the last page is exactly full', async () => {
      const exact = await get(`${POSITIONS_URL}?limit=200`);
      expect((exact.body as PageBody).items).toHaveLength(200);
      expect((exact.body as PageBody).nextCursor).not.toBeNull();
      const closed = await get(`${POSITIONS_URL}?status=closed&limit=10`); // exactly 10 closed positions
      expect((closed.body as PageBody).items).toHaveLength(10);
      expect((closed.body as PageBody).nextCursor).toBeNull();
    });

    it('filters by status, paginated, each status complete and alone', async () => {
      for (const status of POSITION_STATUSES) {
        const pages = await allPages(`${POSITIONS_URL}?status=${status}&limit=4`);
        const ids: unknown[] = pages.flatMap((page) => page.items.map((item) => item.id));
        expect(ids).toEqual(expectedOrder.filter((p) => p.status === status).map((p) => p._id.toHexString()));
        for (const item of pages.flatMap((page) => page.items)) expect(item.status).toBe(status);
      }
    });

    it('serves the filtered strategy apart, and says which one a position belongs to', async () => {
      const filtered = (await get(`${POSITIONS_URL}?strategy=filtered`)).body as PageBody;
      expect(filtered.items.map((item) => [item.mint, item.strategy])).toEqual([[mintOf(211), 'filtered'], [mintOf(210), 'filtered']]);
      const open = (await get(`${POSITIONS_URL}?strategy=filtered&status=open`)).body as PageBody;
      expect(open.items.map((item) => item.mint)).toEqual([mintOf(210)]);
      const baseline = (await get(`${POSITIONS_URL}?strategy=baseline&limit=27`)).body as PageBody;
      expect(new Set(baseline.items.map((item) => item.strategy))).toEqual(new Set(['baseline']));
    });

    it('serves the documented shape: ISO dates, exact string amounts, null when absent, no internal field', async () => {
      const closedHuge = ((await get(`${POSITIONS_URL}?status=closed&limit=200`)).body as PageBody).items
        .find((item) => item.id === positionWithTrades._id.toHexString())!;
      expect(closedHuge).toEqual({
        id: positionWithTrades._id.toHexString(),
        mint: positionWithTrades.mint,
        strategy: 'baseline',
        status: 'closed',
        openedAt: positionWithTrades.openedAt.toISOString(),
        closedAt: new Date(T0 + 7 * HOUR_MS).toISOString(),
        entrySolLamports: '1',
        tokensQty: '1000000',
        exitSolLamports: U64_MAX,
        exitReason: 'takeProfit',
        unevaluableReason: null,
        decisionReasons: ['score above threshold', 'fixture 25'],
      });
      const open = ((await get(`${POSITIONS_URL}?status=open&limit=1`)).body as PageBody).items[0]!;
      expect(open).toMatchObject({ status: 'open', closedAt: null, exitSolLamports: null, exitReason: null });
      const unevaluable = ((await get(`${POSITIONS_URL}?status=unevaluable&limit=1`)).body as PageBody).items[0]!;
      expect(unevaluable).toMatchObject({ status: 'unevaluable', unevaluableReason: 'staleCurve' });
      expect(Object.keys(open).sort()).toEqual(Object.keys(closedHuge).sort());
    });

    it('answers 400 problem+json on a bad status, limit or cursor', async () => {
      const goodCursor = ((await get(`${POSITIONS_URL}?limit=1`)).body as PageBody).nextCursor!;
      const b64 = (value: string): string => Buffer.from(value).toString('base64url');
      const badCursors = [
        'not base64url!!',
        b64('not json'),
        b64(JSON.stringify({ at: 'yesterday', id: '5f8f8c44b54764421b7156c3' })),
        b64(JSON.stringify({ at: '2026-12-01T00:00:00.000Z', id: 'zz' })),
        b64('null'),
        'a'.repeat(201),
      ];
      for (const cursor of badCursors) {
        const res = await get(`${POSITIONS_URL}?cursor=${cursor}`);
        expect([cursor.length, res.status]).toEqual([cursor.length, 400]);
        expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      }
      for (const query of ['strategy=moon', 'strategy=', 'status=moon', 'status=', 'limit=0', 'limit=201', 'limit=abc', 'limit=1.5', 'status=open&status=closed']) {
        expect([query, (await get(`${POSITIONS_URL}?${query}`)).status]).toEqual([query, 400]);
      }
      expect((await get(`${POSITIONS_URL}?cursor=${goodCursor}`)).status).toBe(200); // control: a real cursor passes
    });

    it.each([undefined, 'closed'])('reads a page on the index alone, no in-memory sort (status %s)', async (status) => {
      const connection = app.get<Connection>(getConnectionToken());
      const query = `limit=5${status ? `&status=${status}` : ''}`;
      const cursor = ((await get(`${POSITIONS_URL}?${query}`)).body as PageBody).nextCursor!;
      // what the repository really sends to MongoDB: captured from the driver call, then explained
      const finds: Array<{ filter: object; options: object }> = [];
      connection.base.set('debug', (collection: string, method: string, ...args: unknown[]) => {
        if (collection === Positions.collection.name && method === 'find') {
          finds.push({ filter: args[0] as object, options: args[1] ?? {} });
        }
      });
      let second;
      try {
        second = await get(`${POSITIONS_URL}?${query}&cursor=${cursor}`);
      } finally {
        connection.base.set('debug', false);
      }
      expect((second.body as PageBody).items.length).toBeGreaterThan(0);
      expect(finds).toHaveLength(1);
      const explained = await connection.db!.collection(Positions.collection.name)
        .find(finds[0]!.filter, finds[0]!.options).explain('executionStats') as {
          queryPlanner: { winningPlan: object };
          executionStats: { totalKeysExamined: number; totalDocsExamined: number };
        };
      const plan: string = JSON.stringify(explained.queryPlanner.winningPlan);
      expect(plan).toContain('"stage":"IXSCAN"');
      expect(plan).not.toContain('"stage":"COLLSCAN"');
      expect(plan).not.toContain('"stage":"SORT"'); // an in-memory sort of the collection
      // a page of 5 (+1 probe) from 327 rows: a few keys per branch of the cursor condition, never the collection
      expect(explained.executionStats.totalKeysExamined).toBeLessThanOrEqual(20);
      expect(explained.executionStats.totalDocsExamined).toBeLessThanOrEqual(20);
    });
  });

  describe('GET /positions/:id', () => {
    it('serves the position and its trades oldest first, with exact string amounts and the snapshot used', async () => {
      const res = await get(`${POSITIONS_URL}/${positionWithTrades._id.toHexString()}`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: positionWithTrades._id.toHexString(), mint: positionWithTrades.mint, status: 'closed', exitSolLamports: U64_MAX,
      });
      const trades = (res.body as { trades: Array<Record<string, unknown>> }).trades;
      expect(trades).toHaveLength(2);
      expect(trades[0]).toEqual({
        id: expect.stringMatching(/^[0-9a-f]{24}$/),
        side: 'buy',
        at: new Date(T0 + 6 * HOUR_MS).toISOString(),
        solLamports: '1',
        tokens: ABOVE_2_POW_53,
        curveSnapshotAt: new Date(T0 + 6 * HOUR_MS - 5000).toISOString(),
        reasons: ['score above threshold', 'filters passed'],
      });
      expect(trades[1]).toMatchObject({ side: 'sell', solLamports: U64_MAX, reasons: ['take profit reached'] });
    });

    it('serves an empty trade list for a position without trade', async () => {
      const res = await get(`${POSITIONS_URL}/${positionWithoutTrade._id.toHexString()}`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'open', trades: [] });
    });

    it('answers 404 for an unknown id and 400 for an id that is not an ObjectId', async () => {
      const unknown = await get(`${POSITIONS_URL}/5f8f8c44b54764421b7156c3`);
      expect(unknown.status).toBe(404);
      expect(unknown.headers['content-type']).toMatch(/application\/problem\+json/);
      for (const id of ['xyz', '5f8f8c44b54764421b7156c', 'null']) {
        expect([id, (await get(`${POSITIONS_URL}/${id}`)).status]).toEqual([id, 400]);
      }
    });
  });

  describe('GET /performance', () => {
    const dec = (text: string): Types.Decimal128 => Types.Decimal128.fromString(text);
    const computedAt = new Date(T0);
    // What the Rust worker writes: 64-bit integers and an explicit null for a ratio that does not exist.
    const reportOf = (strategy: PaperStrategy) => ({
      _id: strategy, computedAt, initialCapitalLamports: dec('10000000000'),
      openPositions: Long.fromNumber(2), closedPositions: Long.fromNumber(3), graduatedPositions: Long.fromNumber(1),
      unpricedPositions: Long.fromNumber(4), unreadablePositions: Long.fromNumber(0), wins: Long.fromNumber(1), losses: Long.fromNumber(2),
      netPnlLamports: dec('-9007199254740993'), winRateBps: Long.fromNumber(3333), expectancyLamports: dec('-3002399751580331'),
      profitFactorBps: null, maxDrawdownLamports: dec('0'), maxDrawdownBps: Long.fromNumber(0), peakExposureLamports: dec(U64_MAX),
      unresolvedLamports: dec('500000000'), isSampleTooSmall: true, minClosedPositions: Long.fromNumber(100),
    });

    it('answers 404 problem+json before the first report', async () => {
      const res = await get(PERFORMANCE_URL);
      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    });

    it('serves the report of the worker: exact signed strings, numbers, null for a missing ratio, no internal field', async () => {
      const reports = app.get<Model<PaperPerformance>>(getModelToken(PaperPerformance.name)).collection;
      await reports.insertOne(reportOf('baseline') as never);
      try {
        const res = await get(PERFORMANCE_URL);
        expect(res.status).toBe(200);
        expect(res.body).toEqual({
          computedAt: computedAt.toISOString(), initialCapitalLamports: '10000000000',
          openPositions: 2, closedPositions: 3, graduatedPositions: 1, unpricedPositions: 4, unreadablePositions: 0, wins: 1, losses: 2,
          netPnlLamports: '-9007199254740993', winRateBps: 3333, expectancyLamports: '-3002399751580331', profitFactorBps: null,
          maxDrawdownLamports: '0', maxDrawdownBps: 0, peakExposureLamports: U64_MAX, unresolvedLamports: '500000000',
          isSampleTooSmall: true, minClosedPositions: 100,
        });
        expect((await get(`${PERFORMANCE_URL}?strategy=filtered`)).status).toBe(404); // never the report of another strategy
        await reports.insertOne({ ...reportOf('filtered'), wins: Long.fromNumber(7) } as never);
        expect((await get(`${PERFORMANCE_URL}?strategy=filtered`)).body).toMatchObject({ wins: 7 });
        expect((await get(`${PERFORMANCE_URL}?strategy=moon`)).status).toBe(400);
      } finally {
        await reports.deleteMany({});
      }
    });
  });

  describe('GET /portfolio', () => {
    it('counts the positions by status and sums the realized PnL exactly, beyond 2^53', async () => {
      const res = await get(PORTFOLIO_URL);
      expect(res.status).toBe(200);
      // closed: 8 × (+10) + (U64_MAX − 1) + (−1) = 80 + 18446744073709551614 − 1 = 18446744073709551693
      expect(res.body).toEqual({
        initialCapitalLamports: '10000000000',
        realizedPnlLamports: '18446744073709551693',
        skippedPositions: 0,
        openPositions: 9,
        closedPositions: 10,
        unevaluablePositions: 8 + BULK,
        unrealizedPnlLamports: null,
        maxDrawdownPct: null,
      });
      // control: a floating-point sum of the same amounts is not this value, so the exact string proves the BigInt sum
      expect(String(BigInt(Number(U64_MAX) + 80 - 1))).not.toBe('18446744073709551693');
    });

    it('gives each strategy its own PnL and counts, from the same initial capital', async () => {
      const res = await get(`${PORTFOLIO_URL}?strategy=filtered`);
      expect(res.body).toMatchObject({
        initialCapitalLamports: '10000000000', realizedPnlLamports: '5', openPositions: 1, closedPositions: 1, unevaluablePositions: 0,
      });
      expect((await get(`${PORTFOLIO_URL}?strategy=moon`)).status).toBe(400);
    });

    it('never counts an unevaluable position in the PnL, whatever amount it carries', async () => {
      // 8 unevaluable fixtures carry exitSolLamports = U64_MAX: counted, the PnL would be far above the value above
      const body = (await get(PORTFOLIO_URL)).body as { realizedPnlLamports: string };
      expect(BigInt(body.realizedPnlLamports)).toBe(18446744073709551693n);
    });

    it('skips a closed position whose exit amount is an explicit null (what a serde None writes), without a 500', async () => {
      // `$exists: true` would let this document through and decimalToU64(null) would throw
      const inserted = await Positions.collection.insertOne({
        mint: mintOf(300), status: 'closed', openedAt: new Date(T0), entrySolLamports: Types.Decimal128.fromString('5'),
        exitSolLamports: null, tokensQty: Types.Decimal128.fromString('1'), decisionReasons: ['null exit'],
      });
      try {
        const res = await get(PORTFOLIO_URL);
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({ realizedPnlLamports: '18446744073709551693', closedPositions: 11 });
      } finally {
        await Positions.collection.deleteOne({ _id: inserted.insertedId });
      }
    });

    it('reads an amount written with an exponent (1E+3) exactly, and skips a fractional one, without a 500 (NUM-12)', async () => {
      // Decimal128.toString() gives `1E+3` and `1.5`: BigInt() throws on both. Raw driver writes, as the worker would.
      const closedWith = (n: number, entry: string, exit: string) => ({
        mint: mintOf(n), status: 'closed', openedAt: new Date(T0), entrySolLamports: Types.Decimal128.fromString(entry),
        exitSolLamports: Types.Decimal128.fromString(exit), tokensQty: Types.Decimal128.fromString('1E+3'), decisionReasons: ['exponent'],
      });
      const inserted = await Positions.collection.insertMany([closedWith(301, '1E+1', '1E+3'), closedWith(302, '5', '7.5')]);
      const [exponentId, fractionalId] = [inserted.insertedIds[0], inserted.insertedIds[1]] as [Types.ObjectId, Types.ObjectId];
      try {
        const portfolio: request.Response = await get(PORTFOLIO_URL);
        expect(portfolio.status).toBe(200);
        // previous total + (1000 − 10); the fractional position is skipped, never rounded
        expect(portfolio.body).toMatchObject({ realizedPnlLamports: '18446744073709552683', closedPositions: 12, skippedPositions: 1 });
        const detail: request.Response = await get(`${POSITIONS_URL}/${exponentId.toHexString()}`);
        expect(detail.body).toMatchObject({ entrySolLamports: '10', exitSolLamports: '1000', tokensQty: '1000' });
        const fractional: request.Response = await get(`${POSITIONS_URL}/${fractionalId.toHexString()}`);
        expect(fractional.body).toMatchObject({ exitSolLamports: '7.5' });
      } finally {
        await Positions.collection.deleteMany({ _id: { $in: Object.values(inserted.insertedIds) } });
      }
    });

    it('reads the initial capital from the configuration, as an exact string', async () => {
      const previous: string | undefined = process.env.PAPER_INITIAL_CAPITAL_LAMPORTS;
      const other: TestApp = await createTestApp(mongoUri, { PAPER_INITIAL_CAPITAL_LAMPORTS: U64_MAX });
      try {
        const res = await request(other.app.getHttpServer()).get(PORTFOLIO_URL);
        expect(res.body).toMatchObject({ initialCapitalLamports: U64_MAX });
      } finally {
        // createTestApp assigns process.env without restoring it: do not leak the override to a later app
        if (previous === undefined) delete process.env.PAPER_INITIAL_CAPITAL_LAMPORTS;
        else process.env.PAPER_INITIAL_CAPITAL_LAMPORTS = previous;
        await other.app.close();
      }
    });

    // Destructive: it empties the shared fixtures, so it stays the LAST test of the file.
    it('serves a zero PnL and zero counts on an empty collection', async () => {
      await Positions.deleteMany({ status: { $in: ['closed', 'unevaluable'] } });
      const body = (await get(PORTFOLIO_URL)).body as Record<string, unknown>;
      expect(body).toMatchObject({ realizedPnlLamports: '0', closedPositions: 0, unevaluablePositions: 0, openPositions: 9 });
    });
  });
});
