// What the repository hands back: plain objects (`lean()`), not Mongoose documents.
import type { Types } from 'mongoose';
import type { TokenStatus } from '../../../interfaces/memecoin.types';
import type { AssessmentMeasures, AssessmentScore } from '../entities/token-assessment.entity';

export interface IAssessmentRecord {
  _id: Types.ObjectId;
  mint: string;
  evaluatedAt: Date;
  isFinal: boolean;
  status: TokenStatus;
  reasons: string[];
  score: AssessmentScore | null;
  measures: AssessmentMeasures;
}
