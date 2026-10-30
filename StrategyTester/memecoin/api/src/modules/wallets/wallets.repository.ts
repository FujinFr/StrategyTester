import type { Database } from '../../db/database.js';

export class WalletsRepository {
  constructor(private readonly db: Database) {}

  async add(address: string): Promise<void> { void [this.db, address]; throw new Error('TODO'); }
  async remove(address: string): Promise<void> { void address; throw new Error('TODO'); }
  async listTrades(limit: number, cursor: string | undefined): Promise<unknown[]> { void [limit, cursor]; throw new Error('TODO'); }
  /** Asks the worker to re-sync the Helius webhook (a `jobs` row). */
  async enqueueWebhookSync(): Promise<void> { throw new Error('TODO'); }
}
