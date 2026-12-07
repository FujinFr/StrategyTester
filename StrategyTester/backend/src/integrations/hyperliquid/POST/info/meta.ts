// POST <HYPERLIQUID_INFO_URL> {type:"meta"} — the perp universe; only the coin names are kept.
import { z } from 'zod';
import { readJson } from '../../../common/read-json';
import { HyperliquidRequestError } from '../../errors/hyperliquid.errors';
import { post } from '../post';

const MetaSchema = z.object({ universe: z.array(z.object({ name: z.string() })) });

/** Names of every listed perp, delisted ones included (their history is still served). */
export async function meta(infoUrl: string): Promise<string[]> {
  const response: Response = await post(infoUrl, { 'Content-Type': 'application/json' }, { type: 'meta' });
  const parsed: z.ZodSafeParseResult<z.infer<typeof MetaSchema>> = MetaSchema.safeParse(await readJson(response));
  if (!parsed.success) {
    throw new HyperliquidRequestError(`meta: unexpected response shape (${parsed.error.issues[0]?.message})`);
  }
  return parsed.data.universe.map((coin) => coin.name);
}
