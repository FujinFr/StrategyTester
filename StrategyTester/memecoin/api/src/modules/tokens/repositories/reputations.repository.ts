// Persistence of the creators' reputations. Read-only: the Rust worker is the only writer.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { CreatorReputation } from '../entities/creator-reputation.entity';
import type { IReputationRecord } from '../interfaces/reputation-records.interface';

@Injectable()
export class ReputationsRepository {
  constructor(@InjectModel(CreatorReputation.name) private readonly reputationModel: Model<IReputationRecord>) {}

  /** Null while the creator has too few tokens, or until the worker's next round. */
  async findByCreator(creator: string): Promise<IReputationRecord | null> {
    return this.reputationModel.findById(creator).lean<IReputationRecord>().exec();
  }
}
