// What the repository hands back: plain objects (`lean()`), not Mongoose documents.
import type { HypeMeasure } from '../../../interfaces/memecoin.types';

export interface IHypePartRecord {
  measure: HypeMeasure;
  points: number;
  max: number;
  ratioBps?: number | null;
  text: string;
}

export interface IHypeRecord {
  _id: string;
  computedAt: Date;
  score?: number | null;
  parts: IHypePartRecord[];
}
