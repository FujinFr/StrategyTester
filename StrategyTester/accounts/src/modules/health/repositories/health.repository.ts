// The only database call of the health module: a round trip to the server, touching no collection.
import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { withTimeout } from '../../../utils/with-timeout';
import { DatabaseNotConnectedError } from '../errors/health.errors';
import { PING_TIMEOUT_MS } from '../interfaces/health.interface';

@Injectable()
export class HealthRepository {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  /** Resolves when the database answers, rejects when it errors or stays silent past the timeout. */
  async ping(): Promise<void> {
    const db = this.connection.db; // undefined until the first connection succeeds
    if (db === undefined) {
      throw new DatabaseNotConnectedError();
    }
    await withTimeout(db.admin().ping(), PING_TIMEOUT_MS, 'database ping');
  }
}
