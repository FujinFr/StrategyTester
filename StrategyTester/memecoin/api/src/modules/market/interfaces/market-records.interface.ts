// What the repository hands back: plain objects (`lean()`), not Mongoose documents.
import type { HypeMeasure, ReturnHorizonSecs, TokenStatus } from '../../../interfaces/memecoin.types';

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

export interface IReturnRowRecord {
  status: TokenStatus;
  horizonSecs: ReturnHorizonSecs;
  measured: number;
  graduated: number;
  missing: number;
  rose: number;
  doubled: number;
  medianReturnBps?: number | null;
}

export interface IReturnReportRecord {
  _id: string;
  computedAt: Date;
  since: Date;
  rows: IReturnRowRecord[];
}
