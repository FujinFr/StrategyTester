import type { Database } from '../../db/database.js';
import type { TweetVerdict } from '../../interfaces/memecoin.types.js';

export class TweetsRepository {
  constructor(private readonly db: Database) {}

  async forMint(mint: string): Promise<Array<{ tweetId: string; verdict: TweetVerdict; reasons: string[] }>> {
    void [this.db, mint];
    throw new Error('TODO');
  }

  /** The verdict is computed by the Rust core: the API only queues the request. */
  async enqueueVerification(url: string, mint: string | undefined): Promise<string> {
    void [url, mint];
    throw new Error('TODO');
  }
}
