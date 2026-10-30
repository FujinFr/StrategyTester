// The Kysely instance. The schema belongs to the Rust migrations (memecoin/migrations):
// regenerate the types with `npm run db:types` after every migration, never edit schema.ts.
// Doc: https://kysely.dev/docs/getting-started
import { Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { DB } from './schema.js';

export type Database = Kysely<DB>;

export function createDatabase(connectionString: string): Database {
  return new Kysely<DB>({ dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString }) }) });
}
