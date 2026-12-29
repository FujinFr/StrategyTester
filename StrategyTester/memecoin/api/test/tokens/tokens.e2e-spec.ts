// GET /api/memecoin/tokens, /tokens/:mint and /tokens/:mint/history against a real MongoDB (testcontainers).
// Without Docker the whole suite is reported as skipped (see utils/docker.ts).
import { getAddressDecoder } from '@solana/addresses';
import type { INestApplication } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import type { Connection, Model, Types } from 'mongoose';
import request from 'supertest';
import { TOKEN_STATUSES, type TokenStatus } from '../../src/interfaces/memecoin.types';
import { CurveSnapshot } from '../../src/modules/tokens/entities/curve-snapshot.entity';
import { Token } from '../../src/modules/tokens/entities/token.entity';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp, type TestApp } from '../utils/test-app';

const TOKENS_URL = '/api/memecoin/tokens';
const U64_MAX = '18446744073709551615';
const ABOVE_2_POW_53 = '9007199254740993'; // the first integer a JS number cannot hold
const HOUR_MS = 3_600_000;
const T0: number = Date.parse('2026-12-01T00:00:00Z');

/** A valid Solana address, distinct for every n (32 bytes filled with n, base58-encoded). */
const mintOf = (n: number): string => getAddressDecoder().decode(new Uint8Array(32).fill(n));
const UNKNOWN_MINT: string = mintOf(250);

interface PageBody { items: Array<Record<string, unknown>>; nextCursor: string | null }

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the tokens tests cannot run');
}

(docker ? describe : describe.skip)('GET /tokens, /tokens/:mint, /tokens/:mint/history, with a database', () => {
  let container: StartedMongoDBContainer;
  let app: INestApplication;
  let Tokens: Model<Token>;
  let Snapshots: Model<CurveSnapshot>;
  /** What the list must return, in order: createdAt descending, then _id descending. */
  let expectedOrder: Array<{ mint: string; status: TokenStatus; _id: Types.ObjectId; createdAt: Date }>;
  let tokenWithHistory: { _id: Types.ObjectId; mint: string };
  let tokenWithoutSnapshot: string;
  let tokenWithManySnapshots: { _id: Types.ObjectId; mint: string };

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
    } while (cursor !== null && pages.length < 20);
    return pages;
  }

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    const testApp: TestApp = await createTestApp(`${container.getConnectionString()}/memecoin?directConnection=true`);
    app = testApp.app;
    await testApp.lifecycle.indexesSynced;
    Tokens = app.get<Model<Token>>(getModelToken(Token.name));
    Snapshots = app.get<Model<CurveSnapshot>>(getModelToken(CurveSnapshot.name));

    // 25 tokens in groups of 4 sharing the SAME createdAt: with limit 10 and 5 the page boundaries fall inside
    // a group (checked by the first test below), so only the _id tie-break keeps the pages free of duplicates
    // and holes.
    const docs = Array.from({ length: 25 }, (_, i) => ({
      mint: mintOf(i + 1),
      name: `Token ${i + 1}`,
      symbol: `T${i + 1}`,
      creator: mintOf(100),
      createdAt: new Date(T0 + Math.floor(i / 4) * HOUR_MS),
      status: TOKEN_STATUSES[i % TOKEN_STATUSES.length] as TokenStatus,
    }));
    const created = await Tokens.insertMany(docs);
    expectedOrder = created
      .map((token) => ({ mint: token.mint, status: token.status, _id: token._id as Types.ObjectId, createdAt: token.createdAt }))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a._id.toHexString() < b._id.toHexString() ? 1 : -1));

    // token 1: 7 snapshots inserted out of order; token 2: none
    tokenWithHistory = { _id: created[0]!._id as Types.ObjectId, mint: created[0]!.mint };
    tokenWithoutSnapshot = created[1]!.mint;
    const hours = [3, 0, 6, 1, 5, 2, 4];
    await Snapshots.insertMany(hours.map((h) => ({
      token: tokenWithHistory._id,
      capturedAt: new Date(T0 + h * HOUR_MS),
      virtualSolReserves: h === 6 ? U64_MAX : '30000000000',
      virtualTokenReserves: h === 6 ? ABOVE_2_POW_53 : '1073000000000000',
      realSolReserves: String(h),
      realTokenReserves: '793100000000000',
      isCurveComplete: h === 6,
    })));
    // token 5: 300 snapshots a minute apart, to look at the plan of a history page
    tokenWithManySnapshots = { _id: created[4]!._id as Types.ObjectId, mint: created[4]!.mint };
    await Snapshots.insertMany(Array.from({ length: 300 }, (_, m) => ({
      token: tokenWithManySnapshots._id, capturedAt: new Date(T0 + m * 60_000), virtualSolReserves: '1', virtualTokenReserves: '1',
      realSolReserves: '1', realTokenReserves: '1', isCurveComplete: false,
    })));
    // another token's snapshot, in the same time window: must never leak into the history above
    await Snapshots.create({
      token: created[2]!._id, capturedAt: new Date(T0 + 2 * HOUR_MS), virtualSolReserves: '1', virtualTokenReserves: '1',
      realSolReserves: '1', realTokenReserves: '1', isCurveComplete: false,
    });
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop().catch(() => undefined);
  }, 30_000);

  it('declares and builds the keyset indexes of the list (syncIndexes at boot)', async () => {
    const indexes = await Tokens.collection.indexes();
    expect(indexes).toContainEqual(expect.objectContaining({ key: { createdAt: -1, _id: -1 } }));
    expect(indexes).toContainEqual(expect.objectContaining({ key: { status: 1, createdAt: -1, _id: -1 } }));
  });

  describe('GET /tokens', () => {
    it('has a fixture whose page boundaries cut a group of equal createdAt (limit 10 and 5)', () => {
      for (const limit of [10, 5]) {
        const cutAt: number[] = [];
        for (let boundary = limit; boundary < expectedOrder.length; boundary += limit) {
          if (expectedOrder[boundary - 1]!.createdAt.getTime() === expectedOrder[boundary]!.createdAt.getTime()) cutAt.push(boundary);
        }
        expect([limit, cutAt.length > 0]).toEqual([limit, true]);
      }
    });

    it('walks every page, newest first, without a duplicate or a hole', async () => {
      const pages = await allPages(`${TOKENS_URL}?limit=10`);
      expect(pages.map((page) => page.items.length)).toEqual([10, 10, 5]);
      expect(pages.map((page) => page.nextCursor === null)).toEqual([false, false, true]);
      const mints = pages.flatMap((page) => page.items.map((item) => item.mint));
      expect(mints).toEqual(expectedOrder.map((token) => token.mint));
      expect(new Set(mints).size).toBe(25);
    });

    it('has no extra empty page when the last page is exactly full', async () => {
      const exact = await get(`${TOKENS_URL}?limit=25`);
      expect(exact.body).toMatchObject({ nextCursor: null });
      expect((exact.body as PageBody).items).toHaveLength(25);
      const pages = await allPages(`${TOKENS_URL}?limit=5`);
      expect(pages.map((page) => page.items.length)).toEqual([5, 5, 5, 5, 5]);
    });

    it('serves the documented token shape: ISO date, status, no internal field', async () => {
      const res = await get(`${TOKENS_URL}?limit=1`);
      const [item] = (res.body as PageBody).items;
      expect(Object.keys(item!).sort()).toEqual(['createdAt', 'creator', 'isMayhem', 'mint', 'name', 'status', 'symbol', 'xHandle']);
      expect(item!.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    it.each(TOKEN_STATUSES)('filters on status=%s across pages', async (status) => {
      const pages = await allPages(`${TOKENS_URL}?status=${status}&limit=2`);
      const items = pages.flatMap((page) => page.items);
      expect(items.length).toBeGreaterThan(0);
      expect(items.every((item) => item.status === status)).toBe(true);
      expect(items.map((item) => item.mint)).toEqual(expectedOrder.filter((token) => token.status === status).map((token) => token.mint));
    });

    it('answers 400 problem+json on a bad status, limit or cursor', async () => {
      const goodCursor = ((await get(`${TOKENS_URL}?limit=1`)).body as PageBody).nextCursor!;
      const b64 = (value: string): string => Buffer.from(value).toString('base64url');
      const badCursors = [
        'not base64url!!',                                              // forbidden characters
        b64('not json'),                                                // decodes to junk
        b64(JSON.stringify({ at: 'yesterday', id: '5f8f8c44b54764421b7156c3' })), // not a date
        b64(JSON.stringify({ at: '2026-12-01T00:00:00.000Z', id: 'zz' })),        // not an ObjectId
        b64(JSON.stringify({ at: '2026-12-01', id: '5f8f8c44b54764421b7156c3' })), // not the ISO form we write
        b64(JSON.stringify([1, 2])),
        b64('null'),
        'a'.repeat(201),                                                // too long
      ];
      for (const cursor of badCursors) {
        const res = await get(`${TOKENS_URL}?cursor=${cursor}`);
        expect([cursor.length, res.status]).toEqual([cursor.length, 400]);
        expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      }
      for (const query of ['status=moon', 'limit=0', 'limit=201', 'limit=abc', 'limit=1.5']) {
        expect([query, (await get(`${TOKENS_URL}?${query}`)).status]).toEqual([query, 400]);
      }
      expect((await get(`${TOKENS_URL}?cursor=${goodCursor}`)).status).toBe(200); // control: a real cursor passes
    });
  });

  describe('GET /tokens/:mint', () => {
    it('serves the token with its latest snapshot (the newest capturedAt, not the last inserted)', async () => {
      const res = await get(`${TOKENS_URL}/${tokenWithHistory.mint}`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        mint: tokenWithHistory.mint,
        name: 'Token 1',
        symbol: 'T1',
        creator: mintOf(100),
        createdAt: new Date(T0).toISOString(),
        status: 'rejected',
        isMayhem: null,
        xHandle: null,
        assessment: null,
        latestSnapshot: {
          capturedAt: new Date(T0 + 6 * HOUR_MS).toISOString(),
          virtualSolReserves: U64_MAX,
          virtualTokenReserves: ABOVE_2_POW_53,
          realSolReserves: '6',
          realTokenReserves: '793100000000000',
          isCurveComplete: true,
        },
      });
    });

    it('serializes every Decimal128 as an exact string, never a number', async () => {
      const { latestSnapshot } = (await get(`${TOKENS_URL}/${tokenWithHistory.mint}`)).body as { latestSnapshot: Record<string, unknown> };
      for (const field of ['virtualSolReserves', 'virtualTokenReserves', 'realSolReserves', 'realTokenReserves']) {
        expect(typeof latestSnapshot[field]).toBe('string');
      }
      expect(Number(ABOVE_2_POW_53).toString()).not.toBe(ABOVE_2_POW_53); // the number would have lost it
      expect(latestSnapshot.virtualTokenReserves).toBe(ABOVE_2_POW_53);
    });

    it('answers latestSnapshot null for a token without snapshot', async () => {
      const res = await get(`${TOKENS_URL}/${tokenWithoutSnapshot}`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ mint: tokenWithoutSnapshot, latestSnapshot: null, assessment: null });
    });

    it('answers 404 problem+json for an unknown mint', async () => {
      const res = await get(`${TOKENS_URL}/${UNKNOWN_MINT}`);
      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      expect(res.body).toMatchObject({ status: 404, title: 'Not Found', detail: 'Token not found' });
    });

    it.each([
      ['not-a-mint', 'not base58 (dashes)'],
      ['0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl', 'characters outside the base58 alphabet'],
      ['1'.repeat(44), 'base58 but decodes to 44 bytes'],
      ['1111', 'base58 but too short'],
    ])('answers 400 for the mint %s (%s)', async (mint) => {
      const res = await get(`${TOKENS_URL}/${mint}`);
      expect(res.status).toBe(400);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    });
  });

  describe('GET /tokens/:mint/history', () => {
    const history = (query = ''): string => `${TOKENS_URL}/${tokenWithHistory.mint}/history${query}`;
    const hoursOf = (pages: PageBody[]): number[] =>
      pages.flatMap((page) => page.items).map((item) => (Date.parse(item.capturedAt as string) - T0) / HOUR_MS);

    it('serves the snapshots oldest first, with exact string amounts', async () => {
      const res = await get(history());
      expect(res.status).toBe(200);
      expect(hoursOf([res.body as PageBody])).toEqual([0, 1, 2, 3, 4, 5, 6]);
      const last = (res.body as PageBody).items[6]!;
      expect(last).toMatchObject({ virtualSolReserves: U64_MAX, virtualTokenReserves: ABOVE_2_POW_53, isCurveComplete: true });
      expect((res.body as PageBody).nextCursor).toBeNull();
    });

    it('is paginated by cursor without a duplicate or a hole, and never leaks another token', async () => {
      const pages = await allPages(history('?limit=3'));
      expect(pages.map((page) => page.items.length)).toEqual([3, 3, 1]);
      expect(hoursOf(pages)).toEqual([0, 1, 2, 3, 4, 5, 6]);
      const leaked = pages.flatMap((page) => page.items).filter((item) => item.virtualSolReserves === '1');
      expect(leaked).toEqual([]);
    });

    it('is bounded by from and to, both inclusive', async () => {
      const from = new Date(T0 + 2 * HOUR_MS).toISOString();
      const to = new Date(T0 + 4 * HOUR_MS).toISOString();
      expect(hoursOf(await allPages(history(`?from=${from}&to=${to}&limit=2`)))).toEqual([2, 3, 4]);
      expect(hoursOf(await allPages(history(`?from=${from}&limit=50`)))).toEqual([2, 3, 4, 5, 6]);
      expect(hoursOf(await allPages(history(`?to=${to}&limit=50`)))).toEqual([0, 1, 2, 3, 4]);
      const none = await get(history(`?from=${new Date(T0 + 99 * HOUR_MS).toISOString()}`));
      expect(none.body).toEqual({ items: [], nextCursor: null });
    });

    it('answers 400 for an invalid from, to, range, limit or cursor', async () => {
      const earlier = new Date(T0).toISOString();
      const later = new Date(T0 + HOUR_MS).toISOString();
      for (const query of ['?from=yesterday', '?to=2026-13-45T00:00:00Z', `?from=${later}&to=${earlier}`, '?limit=0', '?cursor=garbage!!']) {
        const res = await get(history(query));
        expect([query, res.status]).toEqual([query, 400]);
        expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      }
    });

    // forms @IsISO8601 lets through: new Date() cannot read the first three (CastError → 500), the fourth has no
    // offset (read in the server's time zone), the next two name a day or an hour that does not exist (rolled over)
    const BAD_INSTANTS = ['2026-W48-1', '2026-335', '20261201T000000Z', '2026-12-01T00:00:00', '2026-02-30T00:00:00Z',
      '2026-12-01T24:00:00Z', '2026-12-01 00:00:00Z', '2026-12-01T00:00:00+25:00', '2026-12-01T00:00:00.1234Z'];

    it.each(BAD_INSTANTS)('answers 400 problem+json for from=%s and for to=%s', async (instant) => {
      for (const name of ['from', 'to']) {
        const res = await get(history(`?${name}=${encodeURIComponent(instant)}`));
        expect([name, res.status]).toEqual([name, 400]);
        expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      }
    });

    it('reads an explicit offset and fractional seconds as the right instant', async () => {
      const from = encodeURIComponent('2026-12-01T01:00:00+01:00'); // = T0 exactly, inclusive
      expect(hoursOf(await allPages(history(`?from=${from}&limit=50`)))).toEqual([0, 1, 2, 3, 4, 5, 6]);
      const to = encodeURIComponent('2026-12-01T02:59:59.999Z'); // keeps 02:00, drops 03:00
      expect(hoursOf(await allPages(history(`?to=${to}&limit=50`)))).toEqual([0, 1, 2]);
    });

    it('order=desc serves the newest first, paginated without a hole or a duplicate, and asc stays the default', async () => {
      const pages = await allPages(history('?order=desc&limit=3'));
      expect(pages.map((page) => page.items.length)).toEqual([3, 3, 1]);
      expect(hoursOf(pages)).toEqual([6, 5, 4, 3, 2, 1, 0]);
      expect(hoursOf([(await get(history('?order=asc'))).body as PageBody])).toEqual([0, 1, 2, 3, 4, 5, 6]);
      const leaked = pages.flatMap((page) => page.items).filter((item) => item.virtualSolReserves === '1');
      expect(leaked).toEqual([]);
    });

    it('order=desc combined with from and to, both inclusive', async () => {
      const from = new Date(T0 + 2 * HOUR_MS).toISOString();
      const to = new Date(T0 + 4 * HOUR_MS).toISOString();
      expect(hoursOf(await allPages(history(`?order=desc&from=${from}&to=${to}&limit=2`)))).toEqual([4, 3, 2]);
      expect(hoursOf(await allPages(history(`?order=desc&from=${from}&limit=50`)))).toEqual([6, 5, 4, 3, 2]);
      expect(hoursOf(await allPages(history(`?order=desc&to=${to}&limit=2`)))).toEqual([4, 3, 2, 1, 0]);
    });

    it('the newest snapshot of the desc history is the latestSnapshot of the token', async () => {
      const first = (await get(history('?order=desc&limit=1'))).body as PageBody;
      const detail = (await get(`${TOKENS_URL}/${tokenWithHistory.mint}`)).body as { latestSnapshot: { capturedAt: string } };
      expect(first.items[0]!.capturedAt).toBe(detail.latestSnapshot.capturedAt);
    });

    it('answers 400 when a cursor of one order is replayed with the other', async () => {
      for (const [written, replayed] of [['asc', 'desc'], ['desc', 'asc']]) {
        const cursor = ((await get(history(`?order=${written}&limit=2`))).body as PageBody).nextCursor!;
        const res = await get(history(`?order=${replayed}&limit=2&cursor=${cursor}`));
        expect([written, res.status]).toEqual([written, 400]);
        expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      }
    });

    it('answers 400 for an order that is neither asc nor desc', async () => {
      for (const order of ['up', 'DESC', '', 'asc,desc']) {
        const res = await get(history(`?order=${order}`));
        expect([order, res.status]).toEqual([order, 400]);
      }
    });

    // what the repository really sends to MongoDB (page 2, after a cursor): captured from the driver call, then explained
    it.each(['asc', 'desc'])('order=%s reads a page with one index range scan (IXSCAN, no SORT), not the whole history', async (order) => {
      const connection = app.get<Connection>(getConnectionToken());
      const url = `${TOKENS_URL}/${tokenWithManySnapshots.mint}/history?order=${order}`;
      const first = await get(`${url}&limit=5`);
      const cursor = (first.body as PageBody).nextCursor!;
      const finds: Array<{ filter: object; options: object }> = [];
      connection.base.set('debug', (collection: string, method: string, ...args: unknown[]) => {
        if (collection === Snapshots.collection.name && method === 'find') {
          finds.push({ filter: args[0] as object, options: args[1] ?? {} });
        }
      });
      let second;
      try {
        second = await get(`${url}&limit=5&cursor=${cursor}`);
      } finally {
        connection.base.set('debug', false);
      }
      expect((second.body as PageBody).items).toHaveLength(5);
      expect(finds).toHaveLength(1);
      const explained = await connection.db!.collection(Snapshots.collection.name)
        .find(finds[0]!.filter, finds[0]!.options).explain('executionStats') as {
          queryPlanner: { winningPlan: object };
          executionStats: { totalKeysExamined: number; totalDocsExamined: number };
        };
      const plan: string = JSON.stringify(explained.queryPlanner.winningPlan);
      expect(plan).toContain('"stage":"IXSCAN"');
      expect(plan).not.toContain('"stage":"SORT"');
      expect(plan).toContain(order === 'desc' ? '"direction":"backward"' : '"direction":"forward"');
      // limit 5 + 1 for the next-page probe: a few keys, not the 300 of the token
      expect(explained.executionStats.totalKeysExamined).toBeLessThanOrEqual(10);
      expect(explained.executionStats.totalDocsExamined).toBeLessThanOrEqual(10);
    });

    it('answers 404 for an unknown mint and 400 for an invalid one', async () => {
      expect((await get(`${TOKENS_URL}/${UNKNOWN_MINT}/history`)).status).toBe(404);
      expect((await get(`${TOKENS_URL}/not-a-mint/history`)).status).toBe(400);
    });

    it('answers an empty page for a token without snapshot', async () => {
      const res = await get(`${TOKENS_URL}/${tokenWithoutSnapshot}/history`);
      expect(res.body).toEqual({ items: [], nextCursor: null });
    });
  });
});
