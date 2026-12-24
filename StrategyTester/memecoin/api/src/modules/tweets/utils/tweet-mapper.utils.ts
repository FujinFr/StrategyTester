// Record → response DTO: dates as ISO strings. The queue's own fields (attempts, nextAttemptAt…) stay inside.
import type { TweetVerificationDto } from '../dto/tweets-response.dto';
import type { ITweetVerificationRecord } from '../interfaces/tweet-records.interface';

export function toTweetVerificationDto(record: ITweetVerificationRecord): TweetVerificationDto {
  return {
    id: record._id.toHexString(),
    tweetId: record.tweetId,
    account: record.account,
    mint: record.mint,
    status: record.status,
    verdict: record.verdict,
    reasons: record.reasons,
    author: record.author,
    postedAt: record.postedAt?.toISOString() ?? null,
    requestedAt: record.requestedAt.toISOString(),
    checkedAt: record.checkedAt?.toISOString() ?? null,
  };
}
