import type { TokensRepository } from './tokens.repository.js';
import type { TokenStatus } from '../../interfaces/memecoin.types.js';

export class TokensService {
  constructor(private readonly tokens: TokensRepository) {}

  async list(status: TokenStatus | undefined, limit: number, cursor: string | undefined): Promise<unknown[]> {
    void [this.tokens, status, limit, cursor];
    throw new Error('TODO');
  }

  /** 404 when unknown. */
  async get(mint: string): Promise<unknown> {
    void mint;
    throw new Error('TODO');
  }
}
