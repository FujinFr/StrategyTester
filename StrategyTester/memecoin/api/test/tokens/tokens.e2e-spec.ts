// GET /api/memecoin/tokens, /tokens/:mint and /tokens/:mint/history against a real MongoDB (testcontainers).
// Without Docker the whole suite is reported as skipped (see utils/docker.ts).
import { getAddressDecoder } from '@solana/addresses';
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import type { Model, Types } from 'mongoose';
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
  let expectedOrder: Array<{ mint: string; status: TokenStatus; _id: Types.ObjectId }>;
  let tokenWithHistory: { _id: Types.ObjectId; mint: string };
  let tokenWithoutSnapshot: string;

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

    // 25 tokens, 5 groups of 5 sharing the SAME createdAt: the page boundaries fall inside a group,
    // so only the _id tie-break keeps the pages free of duplicates and holes.
    const docs = Array.from({ length: 25 }, (_, i) => ({
      mint: mintOf(i + 1),
      name: `Token ${i + 1}`,
      symbol: `T${i + 1}`,
      creator: mintOf(100),
      createdAt: new Date(T0 + Math.floor(i / 5) * HOUR_MS),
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
      expect(Object.keys(item!).sort()).toEqual(['createdAt', 'creator', 'mint', 'name', 'status', 'symbol']);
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
      expect(res.body).toMatchObject({ mint: tokenWithoutSnapshot, latestSnapshot: null });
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
