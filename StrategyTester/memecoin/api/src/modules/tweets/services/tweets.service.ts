import { Injectable } from '@nestjs/common';
import { TweetsRepository } from '../repositories/tweets.repository';

@Injectable()
export class TweetsService {
  constructor(private readonly tweetsRepository: TweetsRepository) {}

  async requestVerification(url: string, mint: string | undefined): Promise<string> { throw new Error('TODO'); }
  async forMint(mint: string): Promise<unknown[]> { throw new Error('TODO'); }
}
