import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import type { TweetVerdict } from '../../../interfaces/memecoin.types';

@Injectable()
export class TweetsRepository {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async forMint(mint: string): Promise<Array<{ tweetId: string; verdict: TweetVerdict; reasons: string[] }>> {
    throw new Error('TODO');
  }

  /** The verdict is computed by the Rust core: the API only queues the request. */
  async enqueueVerification(url: string, mint: string | undefined): Promise<string> {
    throw new Error('TODO');
  }
}
