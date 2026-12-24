// Persistence of the tweet verifications. The API writes the requests, the Rust worker writes the reports.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { isDuplicateKeyError } from '../../../utils/mongo-errors';
import { TweetVerification } from '../entities/tweet-verification.entity';
import type { ITweetVerdict, ITweetVerificationKey, ITweetVerificationRecord } from '../interfaces/tweet-records.interface';

/** A tweet X did find has `lastFoundAt` = `checkedAt`, one it does not know is `fake_or_deleted`. */
const X_NEVER_ANSWERED = { verdict: 'unverifiable', $expr: { $ne: ['$lastFoundAt', '$checkedAt'] } } as const;

@Injectable()
export class TweetsRepository {
  constructor(@InjectModel(TweetVerification.name) private readonly verificationModel: Model<ITweetVerificationRecord>) {}

  /** The last requested verifications of a token, newest first. */
  async listByMint(mint: string, limit: number): Promise<ITweetVerificationRecord[]> {
    return this.verificationModel.find({ mint }).sort({ requestedAt: -1 }).limit(limit).lean<ITweetVerificationRecord[]>().exec();
  }

  /** The verdicts on the tweets of these tokens, last requested first. Few: one per tweet somebody linked to the token. */
  async listVerdictsByMints(mints: string[]): Promise<ITweetVerdict[]> {
    return this.verificationModel
      .find({ mint: { $in: mints }, verdict: { $ne: null } }, { mint: 1, verdict: 1 })
      .sort({ requestedAt: -1 })
      .lean<ITweetVerdict[]>()
      .exec();
  }

  async findById(id: string): Promise<ITweetVerificationRecord | null> {
    return this.verificationModel.findById(id).lean<ITweetVerificationRecord>().exec();
  }

  async findByKey(key: ITweetVerificationKey): Promise<ITweetVerificationRecord | null> {
    return this.verificationModel.findOne(identity(key)).lean<ITweetVerificationRecord>().exec();
  }

  /** Asks for the first check; null when this tweet already has a document (the unique index decides, even under concurrency). */
  async insert(key: ITweetVerificationKey, now: Date): Promise<ITweetVerificationRecord | null> {
    try {
      const created = await this.verificationModel.create({ ...identity(key), requestedAt: now, nextAttemptAt: now });
      return created.toObject();
    } catch (error: unknown) {
      if (isDuplicateKeyError(error)) return null;
      throw error;
    }
  }

  /**
   * Asks for a new check of a finished verification, unless its report is newer than `checkedBefore`, or than `failedBefore`
   * when X never answered: that report says nothing of the tweet. The former report stays readable.
   */
  async askAgain(key: ITweetVerificationKey, checkedBefore: Date, failedBefore: Date, now: Date): Promise<ITweetVerificationRecord | null> {
    return this.verificationModel
      .findOneAndUpdate(
        { ...identity(key), status: 'done', $or: [{ checkedAt: { $lt: checkedBefore } }, { ...X_NEVER_ANSWERED, checkedAt: { $lt: failedBefore } }] },
        { $set: { status: 'pending', attempts: 0, requestedAt: now, nextAttemptAt: now } },
        { returnDocument: 'after' },
      )
      .lean<ITweetVerificationRecord>()
      .exec();
  }
}

/** The three fields of the unique index, and nothing else the caller's object may hold. */
function identity({ tweetId, account, mint }: ITweetVerificationKey): ITweetVerificationKey {
  return { tweetId, account, mint };
}
