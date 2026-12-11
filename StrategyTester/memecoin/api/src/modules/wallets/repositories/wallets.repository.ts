import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';

@Injectable()
export class WalletsRepository {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async add(address: string): Promise<void> { throw new Error('TODO'); }
  async remove(address: string): Promise<void> { throw new Error('TODO'); }
  async listTrades(limit: number, cursor: string | undefined): Promise<unknown[]> { throw new Error('TODO'); }
  /** Asks the worker to re-sync the Helius webhook (a `jobs` document). */
  async enqueueWebhookSync(): Promise<void> { throw new Error('TODO'); }
}
