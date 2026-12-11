// Adding an address already watched → 409 Conflict (not an outcome enum).
import { Injectable } from '@nestjs/common';
import { WalletsRepository } from '../repositories/wallets.repository';

@Injectable()
export class WalletsService {
  constructor(private readonly walletsRepository: WalletsRepository) {}

  async watch(address: string): Promise<void> { throw new Error('TODO'); }
  async unwatch(address: string): Promise<void> { throw new Error('TODO'); }
}
