// POST <HYPERLIQUID_INFO_URL> {type:"candleSnapshot"} — ONE call, no pagination (the caller pages).
// Every other body of POST /info gets its own file next to this one.
import { z } from 'zod';
import { readJson } from '../../../common/read-json';
import { HyperliquidRequestError } from '../../errors/hyperliquid.errors';
import type {
  IHyperliquidCandle,
  IHyperliquidCandleSnapshotRequest,
} from '../../interfaces/hyperliquid.interface';
import { post } from '../post';

const decimal = z.string().refine((s) => s.trim() !== '' && Number.isFinite(Number(s)), 'not a number');

const CandleSchema = z.object({
  t: z.number().int(),
  T: z.number().int(),
  s: z.string(),
  i: z.string(),
  o: decimal,
  h: decimal,
  l: decimal,
  c: decimal,
  v: decimal,
  n: z.number().int(),
});

export async function candleSnapshot(
  infoUrl: string,
  req: IHyperliquidCandleSnapshotRequest,
): Promise<IHyperliquidCandle[]> {
  const response: Response = await post(infoUrl, { 'Content-Type': 'application/json' }, { type: 'candleSnapshot', req });
  const parsed = z.array(CandleSchema).safeParse(await readJson(response));
  if (!parsed.success) {
    throw new HyperliquidRequestError(`candleSnapshot: unexpected response shape (${parsed.error.issues[0]?.message})`);
  }
  return parsed.data;
}
