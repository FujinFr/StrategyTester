import type { Connection } from 'mongoose';
import type { TweetVerdict } from '../../interfaces/memecoin.types.js';

export class TweetsRepository {
  constructor(private readonly connection: Connection) {}

  async forMint(mint: string): Promise<Array<{ tweetId: string; verdict: TweetVerdict; reasons: string[] }>> {
    void [this.connection, mint];
    throw new Error('TODO');
  }

  /** The verdict is computed by the Rust core: the API only queues the request. */
  async enqueueVerification(url: string, mint: string | undefined): Promise<string> {
    void [url, mint];
    throw new Error('TODO');
  }
}
