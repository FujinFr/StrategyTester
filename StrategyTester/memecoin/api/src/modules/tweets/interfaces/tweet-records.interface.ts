// What the repository takes and hands back: plain objects (`lean()`), not Mongoose documents.
import type { Types } from 'mongoose';
import type { TweetVerdict, TweetVerificationStatus } from '../../../interfaces/memecoin.types';

/** A tweet as its link designates it. */
export interface ITweetRef {
  tweetId: string;
  /** Account written in the link: a claim, X serves the tweet whatever is written there. */
  account: string | null;
}

/** What identifies a verification. */
export interface ITweetVerificationKey extends ITweetRef {
  mint: string | null;
}

/** What a list of tokens shows of a finished check. */
export interface ITweetVerdict {
  mint: string;
  verdict: TweetVerdict;
}

/** A request and its report (collection `tweetverifications`: the API asks, the worker answers). */
export interface ITweetVerificationRecord extends ITweetVerificationKey {
  _id: Types.ObjectId;
  status: TweetVerificationStatus;
  requestedAt: Date;
  nextAttemptAt: Date;
  attempts: number;
  verdict: TweetVerdict | null;
  reasons: string[];
  author: string | null;
  postedAt: Date | null;
  checkedAt: Date | null;
  lastFoundAt: Date | null;
}
