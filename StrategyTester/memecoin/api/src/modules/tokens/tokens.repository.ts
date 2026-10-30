// All SQL for tokens. Read-only: the Rust worker is the only writer.
import type { Database } from '../../db/database.js';
import type { TokenStatus } from '../../interfaces/memecoin.types.js';

export class TokensRepository {
  constructor(private readonly db: Database) {}

  async list(status: TokenStatus | undefined, limit: number, cursor: string | undefined): Promise<unknown[]> {
    void [this.db, status, limit, cursor];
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
