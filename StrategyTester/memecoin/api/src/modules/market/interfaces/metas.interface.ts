import type { INamedToken } from '../../tokens/interfaces/token-records.interface';

/** A word that several creators put in the name of their tokens. */
export interface IMeta {
  word: string;
  tokens: number;
  creators: number;
  /** Tokens whose curve was known at their last verdict. */
  judged: number;
  /** Those of them whose price had at least doubled. */
  pumped: number;
  /** Newest first, the pumped ones before the others. */
  examples: INamedToken[];
}

/** The windows offered, in hours. */
export const META_WINDOWS = [1, 6, 24] as const;
export type MetaWindow = (typeof META_WINDOWS)[number];

/** A whole day of tokens is read for each answer: every visitor shares the same one for a while. */
export const METAS_TTL_MS = 300_000;
/**
 * SOL deposited in a curve whose price has doubled. Pump.fun starts at 30 virtual SOL and keeps SOL × tokens constant, so
 * the price is multiplied by ((30 + deposited) / 30)², that is 2 at 30 × (√2 − 1) SOL. In lamports.
 */
export const DOUBLED_PRICE_LAMPORTS = 12_426_406_871n;
