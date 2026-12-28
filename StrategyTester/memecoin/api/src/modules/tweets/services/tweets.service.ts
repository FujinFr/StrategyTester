import { Injectable } from '@nestjs/common';
import type { TweetVerificationDto, TweetVerificationListDto } from '../dto/tweets-response.dto';
import type { VerifyTweetDto } from '../dto/tweets.dto';
import { TweetVerificationNotFoundError } from '../errors/tweets.errors';
import type { ITweetVerificationKey, ITweetVerificationRecord } from '../interfaces/tweet-records.interface';
import { TweetsRepository } from '../repositories/tweets.repository';
import { toTweetVerificationDto } from '../utils/tweet-mapper.utils';
import { parseTweetUrl } from '../utils/tweet-url.utils';

/** A report younger than this is served as it is: X must not be asked twice for the same thing (spec §5). */
const REPORT_FRESH_FOR_MS = 10 * 60_000;
/** Same, when X never answered: soon enough to be useful, late enough to leave X alone. */
const FAILURE_FRESH_FOR_MS = 60_000;
const MAX_LISTED = 50;

@Injectable()
export class TweetsService {
  constructor(private readonly tweetsRepository: TweetsRepository) {}

  /** Queues a check, or returns the one already queued or just done. 400 when the link is not a tweet. */
  async verify(body: VerifyTweetDto): Promise<TweetVerificationDto> {
    const key: ITweetVerificationKey = { ...parseTweetUrl(body.url), mint: body.mint ?? null };
    const now = new Date();
    const checkedBefore = new Date(now.getTime() - REPORT_FRESH_FOR_MS);
    const failedBefore = new Date(now.getTime() - FAILURE_FRESH_FOR_MS);
    const record: ITweetVerificationRecord | null =
      (await this.tweetsRepository.askAgain(key, checkedBefore, failedBefore, now))
      ?? (await this.tweetsRepository.findByKey(key))
      ?? (await this.tweetsRepository.insert(key, now))
      ?? (await this.tweetsRepository.findByKey(key)); // another request inserted it meanwhile
    return toTweetVerificationDto(found(record));
  }

  /** One verification, to follow it until it is done. 404 when the id is unknown. */
  async get(id: string): Promise<TweetVerificationDto> {
    return toTweetVerificationDto(found(await this.tweetsRepository.findById(id)));
  }

  /** The verifications of a token. Empty for an unknown mint: a tweet can be verified before the token is stored. */
  async listByMint(mint: string): Promise<TweetVerificationListDto> {
    const records: ITweetVerificationRecord[] = await this.tweetsRepository.listByMint(mint, MAX_LISTED);
    return { items: records.map(toTweetVerificationDto) };
  }
}

function found(record: ITweetVerificationRecord | null): ITweetVerificationRecord {
  if (record === null) {
    throw new TweetVerificationNotFoundError();
  }
  return record;
}
