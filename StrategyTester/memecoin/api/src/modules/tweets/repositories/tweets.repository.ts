import { Injectable } from '@nestjs/common';
import type { ITweetVerificationRecord } from '../interfaces/tweet-records.interface';

@Injectable()
export class TweetsRepository {
  /** The stored reports of a token, written by the worker. */
  async forMint(mint: string): Promise<ITweetVerificationRecord[]> {
    throw new Error('TODO');
  }

  /** The verdict is computed by the Rust core: the API only queues the request. Returns the id of the queued job. */
  async enqueueVerification(url: string, mint: string | undefined): Promise<string> {
    throw new Error('TODO');
  }
}
