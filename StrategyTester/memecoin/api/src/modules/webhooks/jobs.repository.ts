// Writes into the `jobs` queue consumed by the Rust worker. Idempotent on the tx signature.
import type { Connection } from 'mongoose';
import type { HeliusEvent } from './helius.dto.js';

export class JobsRepository {
  constructor(private readonly connection: Connection) {}

  /** Returns false when this signature was already queued (Helius may resend). */
  async enqueueWalletEvent(event: HeliusEvent): Promise<boolean> {
    void [this.connection, event];
    throw new Error('TODO');
  }
}
