// All persistence of tokens and their curve snapshots. Read-only: the Rust worker is the only writer.
// Every list is keyset-paginated (no offset) on a total order: (createdAt, _id) descending for tokens,
// capturedAt ascending or descending for snapshots (unique per token). `take` is the page size + 1 (see splitPage).
// The models are typed with the plain records they return (`lean()`): the entity classes extend Document<any>,
// whose `_id: any` makes every filter on it untypable.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter, Types } from 'mongoose';
import type { ICursor } from '../../../common/pagination/interfaces/cursor.interface';
import { descendingAfter } from '../../../common/pagination/utils/cursor.utils';
import type { HistoryOrder, TokenStatus } from '../../../interfaces/memecoin.types';
import { CurveSnapshot } from '../entities/curve-snapshot.entity';
import { Token } from '../entities/token.entity';
import type { IAccountUse, ISnapshotRecord, ITimeRange, INamedToken, ITokenRecord } from '../interfaces/token-records.interface';

@Injectable()
export class TokensRepository {
  constructor(
    @InjectModel(Token.name) private readonly tokenModel: Model<ITokenRecord>,
    @InjectModel(CurveSnapshot.name) private readonly snapshotModel: Model<ISnapshotRecord>,
  ) {}

  async list(status: TokenStatus | undefined, after: ICursor | undefined, take: number): Promise<ITokenRecord[]> {
    const filter: QueryFilter<ITokenRecord> = {};
    if (status !== undefined) {
      filter.status = status;
    }
    if (after !== undefined) {
      Object.assign(filter, descendingAfter('createdAt', after));
    }
    return this.tokenModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(take).lean<ITokenRecord[]>().exec();
  }

  async findByMint(mint: string): Promise<ITokenRecord | null> {
    return this.tokenModel.findOne({ mint }).lean<ITokenRecord>().exec();
  }

  /** In no particular order. */
  async findByMints(mints: string[]): Promise<ITokenRecord[]> {
    return this.tokenModel.find({ mint: { $in: mints } }).lean<ITokenRecord[]>().exec();
  }

  /** Names of the tokens created since then, newest first. A day is tens of thousands of them: only what is needed is read. */
  async namesSince(since: Date): Promise<INamedToken[]> {
    return this.tokenModel
      .find({ createdAt: { $gte: since } }, { _id: 0, mint: 1, name: 1, symbol: 1, creator: 1 })
      .sort({ createdAt: -1, _id: -1 }).lean<INamedToken[]>().exec();
  }

  async countByCreator(creator: string): Promise<number> {
    return this.tokenModel.countDocuments({ creator }).exec();
  }

  /** How many creators other than `creator` launched tokens naming this X account, and how many tokens. */
  async accountUseByOthers(xAccount: string, creator: string): Promise<IAccountUse> {
    const [use]: IAccountUse[] = await this.tokenModel.aggregate<IAccountUse>([
      { $match: { xAccount, creator: { $ne: creator } } },
      { $group: { _id: '$creator', tokens: { $sum: 1 } } },
      { $group: { _id: null, creators: { $sum: 1 }, tokens: { $sum: '$tokens' } } },
      { $project: { _id: 0 } },
    ]).exec();
    return use ?? { creators: 0, tokens: 0 };
  }

  /** Since when the database observes the market: nothing is known of what came before. Null without any token. */
  async oldestCreation(): Promise<Date | null> {
    const oldest: Pick<ITokenRecord, 'createdAt'> | null = await this.tokenModel
      .findOne({}, { createdAt: 1 }).sort({ createdAt: 1, _id: 1 }).lean<Pick<ITokenRecord, 'createdAt'>>().exec();
    return oldest?.createdAt ?? null;
  }

  async latestSnapshot(token: Types.ObjectId): Promise<ISnapshotRecord | null> {
    return this.snapshotModel.findOne({ token }).sort({ capturedAt: -1 }).lean<ISnapshotRecord>().exec();
  }

  /**
   * Sorted and paged on `capturedAt` alone: it is unique per token (unique index { token, capturedAt }), so it is a total
   * order and the filter + sort are one index range scan (forward or backward), no in-memory sort. `after.id` is not
   * needed here. The cursor is strict in the direction of travel: after the last row served, `$gt` going up, `$lt` going down.
   */
  async history(token: Types.ObjectId, range: ITimeRange, after: ICursor | undefined, take: number, order: HistoryOrder): Promise<ISnapshotRecord[]> {
    const capturedAt: { $gte?: Date; $lte?: Date; $gt?: Date; $lt?: Date } = {};
    if (range.from !== undefined) capturedAt.$gte = range.from;
    if (range.to !== undefined) capturedAt.$lte = range.to;
    const descending: boolean = order === 'desc';
    if (after !== undefined) capturedAt[descending ? '$lt' : '$gt'] = after.at;
    const filter: QueryFilter<ISnapshotRecord> = { token };
    if (Object.keys(capturedAt).length > 0) {
      filter.capturedAt = capturedAt;
    }
    return this.snapshotModel.find(filter).sort({ capturedAt: descending ? -1 : 1 }).limit(take).lean<ISnapshotRecord[]>().exec();
  }
}
