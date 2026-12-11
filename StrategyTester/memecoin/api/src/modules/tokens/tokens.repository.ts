// All SQL for tokens. Read-only: the Rust worker is the only writer.
import type { Connection } from 'mongoose';
import type { TokenStatus } from '../../interfaces/memecoin.types.js';

export class TokensRepository {
  constructor(private readonly connection: Connection) {}

  async list(status: TokenStatus | undefined, limit: number, cursor: string | undefined): Promise<unknown[]> {
    void [this.connection, status, limit, cursor];
    throw new Error('TODO');
  }

  async findByMint(mint: string): Promise<unknown | undefined> {
    void mint;
    throw new Error('TODO');
  }

  async history(mint: string): Promise<unknown[]> {
    void mint;
    throw new Error('TODO');
  }
}
