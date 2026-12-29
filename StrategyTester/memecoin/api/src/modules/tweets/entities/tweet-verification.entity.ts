import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import {
  TWEET_VERDICTS, TWEET_VERIFICATION_STATUSES, type TweetVerdict, type TweetVerificationStatus,
} from '../../../interfaces/memecoin.types';

/**
 * A tweet to verify, then its report: one document is both the request and the answer, so there is no separate job.
 *
 *   API: asks    { status: pending, nextAttemptAt: now }
 *   worker: takes the due ones, pushes nextAttemptAt back (its lease), asks X, writes the report { status: done }
 *
 * One per (tweet, account written in the link, token): the same tweet under another name is another claim.
 */
@Schema()
export class TweetVerification extends Document<any> {
  @Prop({ type: String, required: true, description: 'Numeric id of the tweet as decimal text (does not fit a JS number)' })
  tweetId: string;

  @Prop({ type: String, default: null, description: 'Account written in the link, lower case, without @; null when the link names none' })
  account: string | null;

  @Prop({ type: String, default: null, description: 'Base58 address of the token the tweet is about; null for a tweet verified alone' })
  mint: string | null;

  @Prop({ type: String, enum: TWEET_VERIFICATION_STATUSES, default: 'pending', required: true, description: 'Whether the worker still has a check to do' })
  status: TweetVerificationStatus;

  @Prop({ type: Date, required: true, description: 'Instant of the last request' })
  requestedAt: Date;

  @Prop({ type: Date, required: true, description: 'Instant from which the worker may take the request (pushed back while it works, and between two tries)' })
  nextAttemptAt: Date;

  @Prop({ type: Number, default: 0, required: true, description: 'Number of tries since the last request' })
  attempts: number;

  @Prop({ type: String, enum: [...TWEET_VERDICTS, null], default: null, description: 'Last verdict of the Rust core, null before the first check' })
  verdict: TweetVerdict | null;

  @Prop({ type: [String], default: [], required: true, description: 'Every finding behind the verdict, as short English sentences' })
  reasons: string[];

  @Prop({ type: String, default: null, description: 'Real author given by X, without @; null while unknown' })
  author: string | null;

  @Prop({ type: Date, default: null, description: 'Instant the tweet was posted, read from its id; null for a tweet older than the dated ids' })
  postedAt: Date | null;

  @Prop({ type: Date, default: null, description: 'Instant of the last check, null before the first one' })
  checkedAt: Date | null;

  @Prop({ type: Date, default: null, description: 'Last instant X confirmed the tweet exists: tells a deleted tweet from one never seen' })
  lastFoundAt: Date | null;

  @Prop({ type: Date, default: null, description: 'Instant to check again that a found tweet still exists (1 h then 24 h after the request); null when none is planned' })
  recheckAt: Date | null;
}

export const TweetVerificationSchema = SchemaFactory.createForClass(TweetVerification);

TweetVerificationSchema.index({ tweetId: 1, account: 1, mint: 1 }, { unique: true });
TweetVerificationSchema.index({ mint: 1, requestedAt: -1 }); // GET /tokens/:mint/tweet-verifications
TweetVerificationSchema.index({ status: 1, nextAttemptAt: 1 }); // the worker's due requests
TweetVerificationSchema.index({ status: 1, recheckAt: 1 }); // the tweets to look at again
