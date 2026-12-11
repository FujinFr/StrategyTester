// GET /api/memecoin/health and the Mongoose entities against a real MongoDB (testcontainers).
// Without Docker the database tests are skipped with an explicit message; the "no database
// answers" tests need no Docker and always run.
// MongoDB: https://node.testcontainers.org/modules/mongodb/
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { MongoDBContainer, type StartedMongoDBContainer } from '@testcontainers/mongodb';
import type { FastifyInstance } from 'fastify';
import type { Connection, Model, Types } from 'mongoose';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { createConnection } from '../src/db/connection.js';
import type { CurveSnapshot } from '../src/db/entities/curve-snapshot.entity.js';
import type { Token } from '../src/db/entities/token.entity.js';
import { buildServer } from '../src/server.js';

const HEALTH_URL = '/api/memecoin/health';
const U64_MAX = '18446744073709551615';

function envFor(mongodbUri: string) {
  return loadEnv({
    MONGODB_URI: mongodbUri,
    LOG_LEVEL: 'error',
    ADMIN_API_TOKEN: 'a'.repeat(32),
    HELIUS_WEBHOOK_AUTH_SECRET: 'b'.repeat(32),
  });
}

// directConnection: the container is a one-node replica set that advertises its internal host name
function uriOf(container: StartedMongoDBContainer): string {
  return `${container.getConnectionString()}/memecoin?directConnection=true`;
}

const newToken = (mint: string) => ({ mint, name: 'Name', symbol: 'SYM', creator: 'Creator1', created_at: new Date() });

function newSnapshot(token: Types.ObjectId, ts: Date, reserve: string = '1') {
  return {
    token,
    ts,
    virtual_sol_reserves: reserve,
    virtual_token_reserves: reserve,
    real_sol_reserves: reserve,
    real_token_reserves: reserve,
    complete: false,
  };
}

describe('GET /api/memecoin/health and the entities, with a database', () => {
  let container: StartedMongoDBContainer | undefined;
  let app: FastifyInstance | undefined;
  let connection: Connection | undefined;
  let Tokens: Model<Token>;
  let Snapshots: Model<CurveSnapshot>;

  beforeAll(async () => {
    try {
      container = await new MongoDBContainer('mongo:7').start();
    } catch (error) {
      console.warn(`SKIPPED: Docker is not available, the database tests cannot run (${String(error)})`);
      return;
    }
    // the app has its own connection; this one lets the tests write and read directly
    connection = createConnection(uriOf(container), pino({ level: 'silent' }));
    await connection.asPromise();
    await connection.syncIndexes();
    Tokens = connection.model<Token>('Token');
    Snapshots = connection.model<CurveSnapshot>('CurveSnapshot');
    app = await buildServer(envFor(uriOf(container)));
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await connection?.close(true);
    await container?.stop().catch(() => undefined); // already stopped by the last test
  });

  it('builds the unique indexes from the models (syncIndexes)', async ({ skip }) => {
    skip(!connection, 'Docker is not running');
    const tokenIndexes = await Tokens.collection.indexes();
    const snapshotIndexes = await Snapshots.collection.indexes();
    expect(tokenIndexes).toContainEqual(expect.objectContaining({ key: { mint: 1 }, unique: true }));
    expect(snapshotIndexes).toContainEqual(expect.objectContaining({ key: { token: 1, ts: 1 }, unique: true }));
  });

  it('gives a new token an _id and the default status "watched"', async ({ skip }) => {
    skip(!connection, 'Docker is not running');
    const token = await Tokens.create(newToken('MintDefaults'));
    expect(token._id).toBeDefined();
    expect(token.status).toBe('watched');
    const stored = await Tokens.findById(token._id).lean();
    expect(stored?.status).toBe('watched');
  });

  it('refuses a duplicate mint and an unknown status', async ({ skip }) => {
    skip(!connection, 'Docker is not running');
    await Tokens.create(newToken('MintDuplicate'));
    await expect(Tokens.create(newToken('MintDuplicate'))).rejects.toThrow(/E11000/);
    await expect(Tokens.create({ ...newToken('MintBadStatus'), status: 'moon' } as never)).rejects.toThrow(/status/);
  });

  it('refuses a second snapshot of the same token at the same ts', async ({ skip }) => {
    skip(!connection, 'Docker is not running');
    const token = await Tokens.create(newToken('MintSnapshots'));
    const ts = new Date('2026-12-10T12:00:00Z');
    await Snapshots.create(newSnapshot(token._id, ts));
    await expect(Snapshots.create(newSnapshot(token._id, ts))).rejects.toThrow(/E11000/);
    await Snapshots.create(newSnapshot(token._id, new Date('2026-12-10T12:00:01Z'))); // another instant is fine
    expect(await Snapshots.countDocuments({ token: token._id })).toBe(2);
  });

  it('reads reserves back exactly, up to u64 max', async ({ skip }) => {
    skip(!connection, 'Docker is not running');
    const token = await Tokens.create(newToken('MintU64'));
    const created = await Snapshots.create(newSnapshot(token._id, new Date('2026-12-10T13:00:00Z'), U64_MAX));
    const stored = await Snapshots.findById(created._id).lean();
    expect(stored?.virtual_sol_reserves.toString()).toBe(U64_MAX);
    expect(stored?.real_token_reserves.toString()).toBe(U64_MAX);
    // a double could not hold it: this is the value it would have been rounded to
    expect(String(Number(U64_MAX))).not.toBe(U64_MAX);
  });

  it('answers 200 { ok: true, db: "up" } when the database answers', async ({ skip }) => {
    skip(!app, 'Docker is not running');
    const response = await app!.inject({ method: 'GET', url: HEALTH_URL });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true, db: 'up' });
  });

  // last on purpose: it stops the container
  it('answers 503 { ok: false, db: "down" } once the database is stopped', async ({ skip }) => {
    skip(!app, 'Docker is not running');
    await container!.stop();
    const response = await app!.inject({ method: 'GET', url: HEALTH_URL });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ ok: false, db: 'down' });
  }, 30_000);
});

describe('GET /api/memecoin/health when no database answers (no Docker needed)', () => {
  it('answers 503 on a connection refused', async () => {
    const app = await buildServer(envFor('mongodb://127.0.0.1:1/memecoin')); // nothing listens on port 1
    try {
      const response = await app.inject({ method: 'GET', url: HEALTH_URL });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ ok: false, db: 'down' });
    } finally {
      await app.close();
    }
  }, 15_000);

  it('answers 503 within the timeout when the database accepts the connection but never replies', async () => {
    const sockets = new Set<Socket>();
    const silent: Server = createServer((socket) => sockets.add(socket)); // accepts, never answers
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const port = (silent.address() as AddressInfo).port;
    const app = await buildServer(envFor(`mongodb://127.0.0.1:${port}/memecoin`));
    try {
      const startedAt = Date.now();
      const response = await app.inject({ method: 'GET', url: HEALTH_URL });
      expect(response.statusCode).toBe(503);
      expect(Date.now() - startedAt).toBeLessThan(5000);
    } finally {
      await app.close(); // takes up to the 5 s server selection timeout: the driver is still trying to connect
      // after the close: the driver may have reopened sockets, and server.close() waits for every one
      sockets.forEach((socket) => socket.destroy());
      await new Promise<void>((resolve) => silent.close(() => resolve()));
    }
  }, 15_000);
});
