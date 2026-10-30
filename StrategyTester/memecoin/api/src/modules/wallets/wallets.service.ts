// Adding an address already watched → 409 Conflict (not an outcome enum).
import { isAddress } from '@solana/addresses';
import type { WalletsRepository } from './wallets.repository.js';

export class WalletsService {
  constructor(private readonly wallets: WalletsRepository) {}

  async watch(address: string): Promise<void> { void [this.wallets, address, isAddress]; throw new Error('TODO'); }
  async unwatch(address: string): Promise<void> { void address; throw new Error('TODO'); }
}
