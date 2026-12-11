import type { Connection } from 'mongoose';

export class WalletsRepository {
  constructor(private readonly connection: Connection) {}

  async add(address: string): Promise<void> { void [this.connection, address]; throw new Error('TODO'); }
  async remove(address: string): Promise<void> { void address; throw new Error('TODO'); }
  async listTrades(limit: number, cursor: string | undefined): Promise<unknown[]> { void [limit, cursor]; throw new Error('TODO'); }
  /** Asks the worker to re-sync the Helius webhook (a `jobs` row). */
  async enqueueWebhookSync(): Promise<void> { throw new Error('TODO'); }
}
