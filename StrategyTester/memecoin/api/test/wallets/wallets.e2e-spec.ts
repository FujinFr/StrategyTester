// /api/memecoin/watched-wallets against a real MongoDB (testcontainers): the list, the detail, and the routes that
// change the watch list (POST, DELETE), which need ADMIN_API_TOKEN. Without Docker the suite is reported as skipped.
import { getAddressDecoder } from '@solana/addresses';
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import type { Model, Types } from 'mongoose';
import request from 'supertest';
import { WatchedWallet } from '../../src/modules/wallets/entities/watched-wallet.entity';
import { isDockerAvailable } from '../utils/docker';
import { createTestApp, type TestApp } from '../utils/test-app';

const URL = '/api/memecoin/watched-wallets';
const ADMIN_TOKEN = 'a'.repeat(32);
const HOUR_MS = 3_600_000;
const T0: number = Date.parse('2026-12-01T00:00:00Z');

/** A valid Solana address, distinct for every n (32 bytes filled with n, base58-encoded). */
const addressOf = (n: number): string => getAddressDecoder().decode(new Uint8Array(32).fill(n));
const ALICE: string = addressOf(1);
const UNKNOWN: string = addressOf(250);

interface PageBody { items: Array<Record<string, unknown>>; nextCursor: string | null }

const docker: boolean = isDockerAvailable();
if (!docker) {
  console.warn('SKIPPED: Docker is not available, the wallets tests cannot run');
}

(docker ? describe : describe.skip)('/watched-wallets, with a database', () => {
  let container: StartedMongoDBContainer;
  let app: INestApplication;
  let Wallets: Model<WatchedWallet>;

  // authorization: null = send no Authorization header at all (undefined would pick the default)
  const authed = (req: request.Test, authorization: string | null = `Bearer ${ADMIN_TOKEN}`): request.Test =>
    authorization === null ? req : req.set('Authorization', authorization);
  const get = (url: string) => request(app.getHttpServer()).get(url);
  const post = (body: unknown, authorization?: string | null) =>
    authed(request(app.getHttpServer()).post(URL), authorization).send(body as object);
  const del = (address: string, authorization?: string | null) =>
    authed(request(app.getHttpServer()).delete(`${URL}/${address}`), authorization);

  /** Follows nextCursor until it is null; returns every page. */
  async function allPages(query: string): Promise<PageBody[]> {
    const pages: PageBody[] = [];
    let cursor: string | null = null;
    do {
      const res = await get(`${URL}?${query}${cursor ? `&cursor=${cursor}` : ''}`);
      expect(res.status).toBe(200);
      pages.push(res.body as PageBody);
      cursor = (res.body as PageBody).nextCursor;
    } while (cursor !== null && pages.length < 30);
    return pages;
  }

  beforeAll(async () => {
    container = await new MongoDBContainer('mongo:7').start();
    const testApp: TestApp = await createTestApp(`${container.getConnectionString()}/memecoin?directConnection=true`);
    app = testApp.app;
    await testApp.lifecycle.indexesSynced;
    Wallets = app.get<Model<WatchedWallet>>(getModelToken(WatchedWallet.name));
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop();
  }, 30_000);

  beforeEach(async () => {
    await Wallets.deleteMany({});
  });

  describe('the admin token (POST and DELETE)', () => {
    const wrongTokens: Array<[string, string | null]> = [
      ['no Authorization header', null],
      ['a wrong token of the same length', `Bearer ${'c'.repeat(32)}`],
      ['a prefix of the right token', `Bearer ${ADMIN_TOKEN.slice(0, 31)}`],
      ['a longer token', `Bearer ${ADMIN_TOKEN}x`],
      ['an empty token', 'Bearer '],
      ['the token without a scheme', ADMIN_TOKEN],
      ['another scheme', `Basic ${ADMIN_TOKEN}`],
      ['a very long token (just under the 16 kB header limit of Node)', `Bearer ${'z'.repeat(15_000)}`],
    ];

    it.each(wrongTokens)('POST with %s → 401 problem details, nothing stored', async (_name, authorization) => {
      const res = await post({ address: ALICE }, authorization);
      expect(res.status).toBe(401);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      expect(res.body).toMatchObject({ type: 'about:blank', title: 'Unauthorized', status: 401, instance: URL });
      expect(await Wallets.countDocuments()).toBe(0);
    });

    it.each(wrongTokens)('DELETE with %s → 401, the wallet is left as it was', async (_name, authorization) => {
      await Wallets.create({ address: ALICE });
      const res = await del(ALICE, authorization);
      expect(res.status).toBe(401);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      expect((await Wallets.findOne({ address: ALICE }))?.active).toBe(true);
    });

    it('is checked before the body and the address: a bad address without the token is a 401, not a 400', async () => {
      expect((await post({ address: 'nope' }, null)).status).toBe(401);
      expect((await del('nope', null)).status).toBe(401);
    });

    it('accepts the scheme in any case (RFC 7235)', async () => {
      expect((await post({ address: ALICE }, `bearer ${ADMIN_TOKEN}`)).status).toBe(201);
    });

    it('does not protect the reads', async () => {
      await Wallets.create({ address: ALICE });
      expect((await get(URL)).status).toBe(200);
      expect((await get(`${URL}/${ALICE}`)).status).toBe(200);
    });
  });

  describe('POST /watched-wallets', () => {
    it('watches a new address: 201 and the wallet, stored active', async () => {
      const before = Date.now();
      const res = await post({ address: ALICE });
      expect(res.status).toBe(201);
      expect(res.body).toEqual({ address: ALICE, active: true, createdAt: expect.any(String), deactivatedAt: null });
      expect(Date.parse(res.body.createdAt as string)).toBeGreaterThanOrEqual(before - 1000);
      expect(Object.keys(res.body as object).sort()).toEqual(['active', 'address', 'createdAt', 'deactivatedAt']);
      const stored = await Wallets.find().lean();
      expect(stored).toHaveLength(1);
      expect(stored[0]).toMatchObject({ address: ALICE, active: true, deactivatedAt: null });
    });

    it('an address that is already watched → 409 problem details, still one wallet', async () => {
      await post({ address: ALICE });
      const res = await post({ address: ALICE });
      expect(res.status).toBe(409);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      expect(res.body).toMatchObject({ title: 'Conflict', status: 409, instance: URL });
      expect(await Wallets.countDocuments()).toBe(1);
    });

    it('five identical requests at once: exactly one 201, four 409, one wallet', async () => {
      const results = await Promise.all(Array.from({ length: 5 }, () => post({ address: ALICE })));
      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
      expect(await Wallets.countDocuments()).toBe(1);
    });

    it('watching again an address that was removed brings it back: 201, active, same createdAt, one wallet', async () => {
      const first = await post({ address: ALICE });
      await del(ALICE);
      const again = await post({ address: ALICE });
      expect(again.status).toBe(201);
      expect(again.body).toEqual({ address: ALICE, active: true, createdAt: first.body.createdAt, deactivatedAt: null });
      expect(await Wallets.countDocuments()).toBe(1);
      expect((await post({ address: ALICE })).status).toBe(409); // and it is a plain duplicate again
    });

    const badBodies: Array<[string, unknown]> = [
      ['no body', undefined],
      ['an empty object', {}],
      ['a missing address', { label: 'x' }],
      ['a number', { address: 12345 }],
      ['null', { address: null }],
      ['an empty string', { address: '' }],
      ['base58 of the wrong length (31 bytes)', { address: getAddressDecoder().decode(new Uint8Array(32).fill(7)).slice(0, 30) }],
      ['characters outside base58 (0, O, I, l)', { address: '0OIl'.repeat(11) }],
      ['an address with a space around it', { address: ` ${ALICE} ` }],
      ['an array of addresses', { address: [ALICE] }],
      ['an array as the body', [{ address: ALICE }]],
    ];
    it.each(badBodies)('%s → 400, nothing stored', async (_name, body) => {
      const res = await post(body);
      expect(res.status).toBe(400);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      expect(await Wallets.countDocuments()).toBe(0);
    });

    it('stores nothing but the address from the body (extra fields are dropped, active cannot be forced)', async () => {
      const res = await post({ address: ALICE, active: false, deactivatedAt: '2020-01-01T00:00:00Z', createdAt: '2020-01-01T00:00:00Z', note: 'x' });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ address: ALICE, active: true, deactivatedAt: null });
      expect(Date.parse(res.body.createdAt as string)).toBeGreaterThan(Date.parse('2021-01-01T00:00:00Z'));
      expect(Object.keys((await Wallets.findOne().lean())!).sort()).toEqual(['__v', '_id', 'active', 'address', 'createdAt', 'deactivatedAt']);
    });
  });

  describe('DELETE /watched-wallets/:address (soft: the wallet is deactivated, not erased)', () => {
    it('stops watching: 204 without a body, active false and deactivatedAt set, the document kept', async () => {
      await post({ address: ALICE });
      const res = await del(ALICE);
      expect(res.status).toBe(204);
      expect(res.text).toBe('');
      const stored = (await Wallets.findOne({ address: ALICE }).lean())!;
      expect(stored.active).toBe(false);
      expect(stored.deactivatedAt).toBeInstanceOf(Date);
    });

    it('is idempotent: removing a removed wallet is a 204 that leaves deactivatedAt as it was', async () => {
      await post({ address: ALICE });
      await del(ALICE);
      const first = (await Wallets.findOne({ address: ALICE }).lean())!.deactivatedAt;
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect((await del(ALICE)).status).toBe(204);
      expect((await Wallets.findOne({ address: ALICE }).lean())!.deactivatedAt).toEqual(first);
    });

    it('an address that was never watched → 404', async () => {
      const res = await del(UNKNOWN);
      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      expect(await Wallets.countDocuments()).toBe(0);
    });

    it.each(['nope', '0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl'])('the address "%s" is not a Solana address → 400', async (address) => {
      expect((await del(address)).status).toBe(400);
    });

    it('touches only the wallet it names', async () => {
      await Wallets.insertMany([{ address: ALICE }, { address: addressOf(2) }]);
      await del(ALICE);
      expect((await Wallets.findOne({ address: addressOf(2) }))?.active).toBe(true);
    });
  });

  describe('GET /watched-wallets/:address', () => {
    it('returns the wallet', async () => {
      await post({ address: ALICE });
      const res = await get(`${URL}/${ALICE}`);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ address: ALICE, active: true, createdAt: expect.any(String), deactivatedAt: null });
    });

    it('still returns a removed wallet, flagged inactive with the removal instant', async () => {
      await post({ address: ALICE });
      await del(ALICE);
      const res = await get(`${URL}/${ALICE}`);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ address: ALICE, active: false, deactivatedAt: expect.any(String) });
      expect(new Date(res.body.deactivatedAt as string).toISOString()).toBe(res.body.deactivatedAt);
    });

    it('an unknown address → 404', async () => {
      const res = await get(`${URL}/${UNKNOWN}`);
      expect(res.status).toBe(404);
      expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    });

    it('an address that is not a Solana address → 400', async () => {
      expect((await get(`${URL}/nope`)).status).toBe(400);
    });
  });

  describe('GET /watched-wallets (keyset pagination, newest first, active wallets only)', () => {
    /** What the list must return, in order: createdAt descending, then _id descending. */
    let expectedOrder: Array<{ address: string; _id: Types.ObjectId; createdAt: Date }>;

    beforeEach(async () => {
      // 25 wallets in groups of 4 sharing the SAME createdAt: with limit 10 and 7 the page boundaries fall inside a
      // group, so only the _id tie-break keeps the pages free of duplicates and holes
      const created = await Wallets.insertMany(
        Array.from({ length: 25 }, (_, i) => ({ address: addressOf(i + 1), createdAt: new Date(T0 + Math.floor(i / 4) * HOUR_MS) })),
      );
      expectedOrder = created
        .map((w) => ({ address: w.address, _id: w._id as Types.ObjectId, createdAt: w.createdAt }))
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a._id.toHexString() < b._id.toHexString() ? 1 : -1));
    });

    it('the test data puts page boundaries inside a group of equal createdAt (else the tie-break is not exercised)', () => {
      const at = (i: number) => expectedOrder[i]!.createdAt.getTime();
      expect(at(9)).toBe(at(10));
      expect(at(6)).toBe(at(7));
    });

    it('serves a page: 50 by default, every field of a wallet, nextCursor null when everything fits', async () => {
      const res = await get(URL);
      expect(res.status).toBe(200);
      const body = res.body as PageBody;
      expect(body.items.map((w) => w.address)).toEqual(expectedOrder.map((w) => w.address));
      expect(body.nextCursor).toBeNull();
      expect(body.items[0]).toEqual({
        address: expectedOrder[0]!.address,
        active: true,
        createdAt: expectedOrder[0]!.createdAt.toISOString(),
        deactivatedAt: null,
      });
    });

    it.each([10, 7, 5, 1, 24, 25])('pages of %i: no duplicate, no hole, same order as one big page', async (limit) => {
      const pages = await allPages(`limit=${limit}`);
      expect(pages.flatMap((p) => p.items.map((w) => w.address))).toEqual(expectedOrder.map((w) => w.address));
      expect(pages.slice(0, -1).every((p) => p.items.length === limit && p.nextCursor !== null)).toBe(true);
      expect(pages.at(-1)!.nextCursor).toBeNull();
    });

    it('a last page that is exactly full has no next cursor', async () => {
      const pages = await allPages('limit=25');
      expect(pages).toHaveLength(1);
      expect(pages[0]!.nextCursor).toBeNull();
    });

    it('does not list a removed wallet, and pages stay consistent around it', async () => {
      const removed = [expectedOrder[0]!.address, expectedOrder[7]!.address, expectedOrder[24]!.address];
      for (const address of removed) await del(address);
      const pages = await allPages('limit=6');
      const served = pages.flatMap((p) => p.items.map((w) => w.address));
      expect(served).toEqual(expectedOrder.map((w) => w.address).filter((a) => !removed.includes(a)));
      expect(pages.every((p) => p.items.every((w) => w.active === true))).toBe(true);
    });

    it('a wallet added after page 1 is not in the next page (the cursor is a position, not an offset)', async () => {
      const first = (await get(`${URL}?limit=10`)).body as PageBody;
      await post({ address: addressOf(200) });
      const second = (await get(`${URL}?limit=10&cursor=${first.nextCursor}`)).body as PageBody;
      expect(second.items.map((w) => w.address)).toEqual(expectedOrder.slice(10, 20).map((w) => w.address));
    });

    it('is empty without any wallet', async () => {
      await Wallets.deleteMany({});
      const res = await get(URL);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ items: [], nextCursor: null });
    });

    it.each(['0', '-1', '201', 'abc', '1.5', ''])('limit "%s" → 400', async (limit) => {
      expect((await get(`${URL}?limit=${limit}`)).status).toBe(400);
    });

    it.each(['not-a-cursor', '!!!', 'e30', Buffer.from('{"at":"nope","id":"zz"}').toString('base64url'), 'a'.repeat(201)])(
      'the cursor "%s" → 400 problem details, never a 500',
      async (cursor) => {
        const res = await get(`${URL}?cursor=${cursor}`);
        expect(res.status).toBe(400);
        expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
      },
    );
  });

  it('builds its unique index on the address and the keyset index from the entity (syncIndexes at boot)', async () => {
    const indexes = await Wallets.collection.indexes();
    expect(indexes).toContainEqual(expect.objectContaining({ key: { address: 1 }, unique: true }));
    expect(indexes).toContainEqual(expect.objectContaining({ key: { active: 1, createdAt: -1, _id: -1 } }));
  });
});
