// The only SQL of the health module: a round trip to the database, touching no table.
import { sql } from 'kysely';
import type { Database } from '../../db/database.js';
import { withTimeout } from '../../utils/with-timeout.js';

// short on purpose: a probe that hangs is as bad as one that fails
export const PING_TIMEOUT_MS = 2000;

export class HealthRepository {
  constructor(private readonly db: Database) {}

  // resolves when the database answers, rejects when it errors or stays silent past the timeout
  async ping(): Promise<void> {
    await withTimeout(sql`select 1`.execute(this.db), PING_TIMEOUT_MS, 'database ping');
  }
}
