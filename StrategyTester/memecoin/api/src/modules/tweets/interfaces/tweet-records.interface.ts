// What the repository hands back: plain objects, not Mongoose documents.
import type { TweetVerdict } from '../../../interfaces/memecoin.types';

/** A stored tweet verification report (collection `tweet_verifications`, written by the worker). */
export interface ITweetVerificationRecord {
  tweetId: string;
  verdict: TweetVerdict;
  reasons: string[];
}
