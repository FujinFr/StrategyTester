// Transport contract of the tweet verification routes (response side). No route yet.
import { ApiProperty } from '@nestjs/swagger';
import { TWEET_VERDICTS, type TweetVerdict } from '../../../interfaces/memecoin.types';

/** Answer of POST /tweets/verify: the verdict is computed later, by the worker. */
export class TweetVerificationRequestedDto {
  @ApiProperty({ description: 'Id of the queued verification job (24 hexadecimal characters)', example: '5f8f8c44b54764421b7156c3' })
  jobId: string;
}

/** One verification report of a tweet. */
export class TweetVerificationDto {
  @ApiProperty({ description: 'Numeric id of the tweet as decimal text (a Snowflake id does not fit a JS number)', example: '1234567890123456789' })
  tweetId: string;

  @ApiProperty({ enum: TWEET_VERDICTS, description: 'Deterministic verdict computed by the Rust core; a network error is never "authentic"' })
  verdict: TweetVerdict;

  @ApiProperty({ type: [String], description: 'Why this verdict: one short sentence per check that decided it' })
  reasons: string[];
}
