import type { TweetsRepository } from './tweets.repository.js';

export class TweetsService {
  constructor(private readonly tweets: TweetsRepository) {}

  async requestVerification(url: string, mint: string | undefined): Promise<string> { void [this.tweets, url, mint]; throw new Error('TODO'); }
  async forMint(mint: string): Promise<unknown[]> { void mint; throw new Error('TODO'); }
}
