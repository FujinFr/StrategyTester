// Writes into the `jobs` queue consumed by the Rust worker. Idempotent on the tx signature.
import type { Database } from '../../db/database.js';
import type { HeliusEvent } from './helius.dto.js';

export class JobsRepository {
  constructor(private readonly db: Database) {}

  /** Returns false when this signature was already queued (Helius may resend). */
  async enqueueWalletEvent(event: HeliusEvent): Promise<boolean> {
    void [this.db, event];
    throw new Error('TODO');
  }
}
