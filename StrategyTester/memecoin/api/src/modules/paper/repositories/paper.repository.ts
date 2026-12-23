// All persistence of the paper portfolio. Read-only: the Rust worker is the only writer.
// The list is keyset-paginated (no offset) on the total order (openedAt, _id) descending; `take` is the page size + 1.
// The models are typed with the plain records they return (`lean()`), as in TokensRepository.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter, Types } from 'mongoose';
import { POSITION_STATUSES, type PositionStatus } from '../../../interfaces/memecoin.types';
import type { ICursor } from '../../../common/pagination/interfaces/cursor.interface';
import { descendingAfter } from '../../../common/pagination/utils/cursor.utils';
import { PaperPosition } from '../entities/paper-position.entity';
import { PaperTrade } from '../entities/paper-trade.entity';
import type { IClosedAmounts, IPositionRecord, IStatusCounts, ITradeRecord } from '../interfaces/paper-records.interface';

@Injectable()
export class PaperRepository {
  constructor(
    @InjectModel(PaperPosition.name) private readonly positionModel: Model<IPositionRecord>,
    @InjectModel(PaperTrade.name) private readonly tradeModel: Model<ITradeRecord>,
  ) {}

  async list(status: PositionStatus | undefined, after: ICursor | undefined, take: number): Promise<IPositionRecord[]> {
    const filter: QueryFilter<IPositionRecord> = {};
    if (status !== undefined) {
      filter.status = status;
    }
    if (after !== undefined) {
      Object.assign(filter, descendingAfter('openedAt', after));
    }
    return this.positionModel.find(filter).sort({ openedAt: -1, _id: -1 }).limit(take).lean<IPositionRecord[]>().exec();
  }

  async findById(id: string): Promise<IPositionRecord | null> {
    return this.positionModel.findById(id).lean<IPositionRecord>().exec();
  }

  /** The decision journal of a position, oldest first; `_id` makes the order total. */
  async tradesOf(positionId: Types.ObjectId): Promise<ITradeRecord[]> {
    return this.tradeModel.find({ positionId }).sort({ at: 1, _id: 1 }).lean<ITradeRecord[]>().exec();
  }

  /** One aggregation on the status index; a status with no position is 0. */
  async countByStatus(): Promise<IStatusCounts> {
    const groups: Array<{ _id: PositionStatus; count: number }> = await this.positionModel
      .aggregate<{ _id: PositionStatus; count: number }>([{ $group: { _id: '$status', count: { $sum: 1 } } }]).exec();
    const counts: IStatusCounts = Object.fromEntries(POSITION_STATUSES.map((status) => [status, 0])) as IStatusCounts;
    for (const group of groups) {
      counts[group._id] = group.count;
    }
    return counts;
  }

  /**
   * The entry and exit amounts of every closed position, streamed (never one big array). Only `closed` counts, and a
   * closed position without an exit amount is skipped: an exit is never invented. `$ne: null` skips both a missing
   * field and an explicit null (what a serde `None` writes), which `$exists: true` would let through.
   */
  closedAmounts(): AsyncIterable<IClosedAmounts> {
    return this.positionModel
      .find({ status: 'closed', exitSolLamports: { $ne: null } }, { entrySolLamports: 1, exitSolLamports: 1, _id: 0 })
      .lean<IClosedAmounts[]>()
      .cursor();
  }

  /** Strategy vs random baseline, with the "sample too small" flag (spec §12). */
  async performance(): Promise<unknown> { throw new Error('TODO'); }
  async setMode(mode: 'observation' | 'paper_manual' | 'paper_auto'): Promise<void> { throw new Error('TODO'); }
}
