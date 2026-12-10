// GET /api/memecoin/health against a real Postgres (testcontainers) with the real migration applied.
// Without Docker the database tests are skipped with an explicit message; the "no database
// answers" tests need no Docker and always run.
// Postgres: https://node.testcontainers.org/modules/postgresql/
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { fileURLToPath } from 'node:url';
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { buildServer } from '../src/server.js';

const MIGRATION = fileURLToPath(new URL('../../migrations/0001_init.sql', import.meta.url));
const HEALTH_URL = '/api/memecoin/health';

function envFor(databaseUrl: string) {
  return loadEnv({
    DATABASE_URL: databaseUrl,
    LOG_LEVEL: 'error',
    ADMIN_API_TOKEN: 'a'.repeat(32),
    HELIUS_WEBHOOK_AUTH_SECRET: 'b'.repeat(32),
  });
}

async function applyMigration(connectionUri: string): Promise<void> {
  const client = new pg.Client({ connectionString: connectionUri });
  await client.connect();
  try {
    await client.query(readFileSync(MIGRATION, 'utf8')); // no parameters: several statements are allowed
  } finally {
    await client.end();
  }
}

async function tableNames(connectionUri: string): Promise<string[]> {
  const rows = await query<{ table_name: string }>(
    connectionUri,
    "select table_name from information_schema.tables where table_schema = 'public' order by table_name",
  );
  return rows.map((row) => row.table_name);
}

// runs one statement on a fresh connection and returns its rows
async function query<Row extends pg.QueryResultRow>(connectionUri: string, text: string, values: unknown[] = []): Promise<Row[]> {
  const client = new pg.Client({ connectionString: connectionUri });
  await client.connect();
  try {
    return (await client.query<Row>(text, values)).rows;
  } finally {
    await client.end();
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('GET /api/memecoin/health with a database', () => {
  let container: StartedPostgreSqlContainer | undefined;
  let app: FastifyInstance | undefined;

  beforeAll(async () => {
    try {
      container = await new PostgreSqlContainer('postgres:17-alpine').start();
    } catch (error) {
      console.warn(`SKIPPED: Docker is not available, the database tests cannot run (${String(error)})`);
      return;
    }
    await applyMigration(container.getConnectionUri());
    app = await buildServer(envFor(container.getConnectionUri()));
  }, 180_000);

  afterAll(async () => {
    await app?.close();
    await container?.stop().catch(() => undefined); // already stopped by the last test
  });

  it('creates the two tables of the first migration', async ({ skip }) => {
    skip(!container, 'Docker is not running');
    expect(await tableNames(container!.getConnectionUri())).toEqual(['curve_snapshots', 'tokens']);
  });

  it('gives a row an uuid id by itself, and links a snapshot by token_id', async ({ skip }) => {
    skip(!container, 'Docker is not running');
    const uri = container!.getConnectionUri();
    const [token] = await query<{ id: string; status: string }>(
      uri,
      "insert into tokens (mint, name, symbol, creator, created_at) values ('Mint1', 'Name', 'SYM', 'Creator1', now()) returning id, status",
    );
    expect(token?.id).toMatch(UUID);
    expect(token?.status).toBe('watched'); // the column default

    const [snapshot] = await query<{ id: string; token_id: string }>(
      uri,
      `insert into curve_snapshots (token_id, ts, virtual_sol_reserves, virtual_token_reserves, real_sol_reserves, real_token_reserves, complete)
       values ($1, now(), 30000000000, 1073000000000000, 0, 793100000000000, false) returning id, token_id`,
      [token!.id],
    );
    expect(snapshot?.id).toMatch(UUID);
    expect(snapshot?.token_id).toBe(token!.id);

    const joined = await query<{ mint: string }>(
      uri,
      'select t.mint from curve_snapshots s join tokens t on t.id = s.token_id where s.id = $1',
      [snapshot!.id],
    );
    expect(joined).toEqual([{ mint: 'Mint1' }]);
  });

  it('refuses a duplicate mint and a snapshot of an unknown token', async ({ skip }) => {
    skip(!container, 'Docker is not running');
    const uri = container!.getConnectionUri();
    await expect(
      query(uri, "insert into tokens (mint, name, symbol, creator, created_at) values ('Mint1', 'N', 'S', 'C', now())"),
    ).rejects.toThrow(/unique/);
    await expect(
      query(
        uri,
        `insert into curve_snapshots (token_id, ts, virtual_sol_reserves, virtual_token_reserves, real_sol_reserves, real_token_reserves, complete)
         values (gen_random_uuid(), now(), 1, 1, 1, 1, false)`,
      ),
    ).rejects.toThrow(/foreign key/);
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
    const app = await buildServer(envFor('postgres://app:app@127.0.0.1:1/memecoin')); // nothing listens on port 1
    try {
      const response = await app.inject({ method: 'GET', url: HEALTH_URL });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ ok: false, db: 'down' });
    } finally {
      await app.close();
    }
  });

  it('answers 503 within the timeout when the database accepts the connection but never replies', async () => {
    const sockets = new Set<import('node:net').Socket>();
    const silent: Server = createServer((socket) => sockets.add(socket)); // accepts, never answers
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const port = (silent.address() as import('node:net').AddressInfo).port;
    const app = await buildServer(envFor(`postgres://app:app@127.0.0.1:${port}/memecoin`));
    try {
      const startedAt = Date.now();
      const response = await app.inject({ method: 'GET', url: HEALTH_URL });
      expect(response.statusCode).toBe(503);
      expect(Date.now() - startedAt).toBeLessThan(5000);
    } finally {
      // sockets first: pool.end() inside app.close() waits for the pending connection to settle
      sockets.forEach((socket) => socket.destroy());
      await app.close();
      await new Promise<void>((resolve) => silent.close(() => resolve()));
    }
  }, 15_000);
});
