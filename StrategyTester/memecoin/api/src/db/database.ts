// The Kysely instance. The schema belongs to the Rust migrations (memecoin/migrations):
// regenerate the types with `npm run db:types` after every migration, never edit schema.ts.
// Doc: https://kysely.dev/docs/getting-started
import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from './schema.js';

export type Database = Kysely<DB>;

// `onIdleError`: pg emits 'error' on the pool when an idle connection dies (database restarted,
// network cut). Without a listener Node treats it as uncaught and the process crashes.
export function createDatabase(connectionString: string, onIdleError: (error: Error) => void): Database {
  // connectionTimeoutMillis: without it a connection attempt to a database that accepts the socket
  // but never answers hangs forever, and pool.end() (app shutdown) waits for it just as long.
  const pool = new pg.Pool({ connectionString, connectionTimeoutMillis: 5000 });
  pool.on('error', onIdleError);
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool }) });
}
