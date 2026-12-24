// Persistence of the verdicts on the tokens. Read-only: the Rust worker is the only writer.
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, QueryFilter } from 'mongoose';
import type { ICursor } from '../../../common/pagination/interfaces/cursor.interface';
import { descendingAfter } from '../../../common/pagination/utils/cursor.utils';
import { TokenAssessment } from '../entities/token-assessment.entity';
import type { IAssessmentRecord } from '../interfaces/assessment-records.interface';

@Injectable()
export class AssessmentsRepository {
  constructor(@InjectModel(TokenAssessment.name) private readonly assessmentModel: Model<IAssessmentRecord>) {}

  async findByMint(mint: string): Promise<IAssessmentRecord | null> {
    return this.assessmentModel.findOne({ mint }).lean<IAssessmentRecord>().exec();
  }

  /** In no particular order. */
  async findByMints(mints: string[]): Promise<IAssessmentRecord[]> {
    return this.assessmentModel.find({ mint: { $in: mints } }).lean<IAssessmentRecord[]>().exec();
  }

  /**
   * Always filtered on the score, 0 included: it leaves out the tokens without one, and the partial index needs it.
   * A new verdict moves its token to the top: judged again during a walk, a token not served yet is on the first page, not further on.
   */
  async listScored(minScore: number, after: ICursor | undefined, take: number): Promise<IAssessmentRecord[]> {
    const filter: QueryFilter<IAssessmentRecord> = { 'score.total': { $gte: minScore } };
    if (after !== undefined) {
      Object.assign(filter, descendingAfter('evaluatedAt', after));
    }
    return this.assessmentModel.find(filter).sort({ evaluatedAt: -1, _id: -1 }).limit(take).lean<IAssessmentRecord[]>().exec();
  }
}
