import { Injectable } from '@nestjs/common';
import type { ITweetVerificationRecord } from '../interfaces/tweet-records.interface';
import { TweetsRepository } from '../repositories/tweets.repository';

@Injectable()
export class TweetsService {
  constructor(private readonly tweetsRepository: TweetsRepository) {}

  /** Queues a verification and returns the id of its job. */
  async requestVerification(url: string, mint: string | undefined): Promise<string> { throw new Error('TODO'); }

  /** The verification reports of a token. */
  async forMint(mint: string): Promise<ITweetVerificationRecord[]> { throw new Error('TODO'); }
}
