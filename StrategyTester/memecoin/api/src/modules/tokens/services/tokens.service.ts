import { Injectable } from '@nestjs/common';
import type { TokenStatus } from '../../../interfaces/memecoin.types';
import { TokensRepository } from '../repositories/tokens.repository';

@Injectable()
export class TokensService {
  constructor(private readonly tokensRepository: TokensRepository) {}

  async list(status: TokenStatus | undefined, limit: number, cursor: string | undefined): Promise<unknown[]> {
    throw new Error('TODO');
  }

  /** 404 when unknown. */
  async get(mint: string): Promise<unknown> {
    throw new Error('TODO');
  }
}
