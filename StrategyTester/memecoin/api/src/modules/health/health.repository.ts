// The only database call of the health module: a round trip to the server, touching no collection.
import type { Connection } from 'mongoose';
import { withTimeout } from '../../utils/with-timeout.js';

// short on purpose: a probe that hangs is as bad as one that fails
export const PING_TIMEOUT_MS = 2000;

export class HealthRepository {
  constructor(private readonly connection: Connection) {}

  // resolves when the database answers, rejects when it errors or stays silent past the timeout
  async ping(): Promise<void> {
    const db = this.connection.db; // undefined until the first connection succeeds
    if (db === undefined) {
      throw new Error('database is not connected');
    }
    await withTimeout(db.admin().ping(), PING_TIMEOUT_MS, 'database ping');
  }
}
