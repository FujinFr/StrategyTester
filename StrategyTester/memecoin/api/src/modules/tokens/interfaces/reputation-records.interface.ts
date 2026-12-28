// What the repository hands back: plain objects (`lean()`), not Mongoose documents.
import type { ReputationPart } from '../entities/creator-reputation.entity';

export interface IReputationRecord {
  /** Address of the creator. */
  _id: string;
  computedAt: Date;
  parts: ReputationPart[];
}
