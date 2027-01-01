// POST <HYPERLIQUID_INFO_URL> {type:"metaAndAssetCtxs"} — the perp universe and the live figures of each perp, in the same order.
import { z } from 'zod';
import { readJson } from '../../../common/read-json';
import { HyperliquidRequestError } from '../../errors/hyperliquid.errors';
import type { IHyperliquidPerp } from '../../interfaces/hyperliquid.interface';
import { post } from '../post';

const MetaAndAssetCtxsSchema = z.tuple([
  z.object({ universe: z.array(z.object({ name: z.string(), isDelisted: z.boolean().optional() })) }),
  z.array(z.object({
    dayNtlVlm: z.string().nullish(),
    funding: z.string().nullish(),
    openInterest: z.string().nullish(),
    markPx: z.string().nullish(),
    prevDayPx: z.string().nullish(),
  })),
]).refine(([{ universe }, contexts]) => universe.length === contexts.length, 'as many contexts as perps expected');

/** Every perp, delisted ones included, with its live figures; one that is missing does not hide the perp. */
export async function metaAndAssetCtxs(infoUrl: string): Promise<IHyperliquidPerp[]> {
  const response: Response = await post(infoUrl, { 'Content-Type': 'application/json' }, { type: 'metaAndAssetCtxs' });
  const parsed: z.ZodSafeParseResult<z.infer<typeof MetaAndAssetCtxsSchema>> =
    MetaAndAssetCtxsSchema.safeParse(await readJson(response));
  if (!parsed.success) {
    throw new HyperliquidRequestError(`metaAndAssetCtxs: unexpected response shape (${parsed.error.issues[0]?.message})`);
  }
  const [{ universe }, contexts] = parsed.data;
  return universe.map(({ name, isDelisted = false }, k) => ({ name, isDelisted, ...contexts[k]! }));
}
