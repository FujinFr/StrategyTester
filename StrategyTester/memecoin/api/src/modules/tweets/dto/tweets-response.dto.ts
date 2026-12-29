// Transport contract of the tweet verification routes (response side).
import { ApiProperty } from '@nestjs/swagger';
import {
  TWEET_VERDICTS, TWEET_VERIFICATION_STATUSES, type TweetVerdict, type TweetVerificationStatus,
} from '../../../interfaces/memecoin.types';

/** One verification of a tweet: the request, then its report. */
export class TweetVerificationDto {
  @ApiProperty({ description: 'Id of the verification (24 hexadecimal characters)', example: '5f8f8c44b54764421b7156c3' })
  id: string;

  @ApiProperty({ description: 'Numeric id of the tweet as decimal text (a Snowflake id does not fit a JS number)', example: '1234567890123456789' })
  tweetId: string;

  @ApiProperty({ type: String, nullable: true, description: 'Account written in the link, without @ (a claim, not the author); null when the link names none', example: 'user' })
  account: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Base58 address of the token the tweet was compared with; null when it was verified alone' })
  mint: string | null;

  @ApiProperty({ enum: TWEET_VERIFICATION_STATUSES, description: 'pending: a check is still to come (a verdict may already be there, from a former or failed try); done: no more check planned' })
  status: TweetVerificationStatus;

  @ApiProperty({ enum: TWEET_VERDICTS, nullable: true, description: 'Deterministic verdict of the Rust core, null before the first check; a network error is never "authentic"' })
  verdict: TweetVerdict | null;

  @ApiProperty({ type: [String], description: 'Everything the checks found, one short English sentence each' })
  reasons: string[];

  @ApiProperty({ type: String, nullable: true, description: 'Real author of the tweet given by X, without @; null while unknown' })
  author: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Instant the tweet was posted, read from its id; null when the id holds no date' })
  postedAt: string | null;

  @ApiProperty({ format: 'date-time', description: 'Instant of the last request' })
  requestedAt: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, description: 'Instant of the last check, null before the first one' })
  checkedAt: string | null;
}

export class TweetVerificationListDto {
  @ApiProperty({ type: [TweetVerificationDto], description: 'The 50 most recently requested verifications, newest first' })
  items: TweetVerificationDto[];
}
