// POST <HYPERLIQUID_INFO_URL> {type:"fundingHistory"} — ONE call, no pagination: at most 500 payments, the oldest first.
import { z } from 'zod';
import { readJson } from '../../../common/read-json';
import { HyperliquidRequestError } from '../../errors/hyperliquid.errors';
import type { IHyperliquidFunding, IHyperliquidFundingRequest } from '../../interfaces/hyperliquid.interface';
import { decimal } from '../../utils/decimal';
import { post } from '../post';

const FundingSchema = z.object({ time: z.number().int(), fundingRate: decimal });

export async function fundingHistory(infoUrl: string, req: IHyperliquidFundingRequest): Promise<IHyperliquidFunding[]> {
  const response: Response = await post(infoUrl, { 'Content-Type': 'application/json' }, { type: 'fundingHistory', ...req });
  const parsed: z.ZodSafeParseResult<IHyperliquidFunding[]> = z.array(FundingSchema).safeParse(await readJson(response));
  if (!parsed.success) {
    throw new HyperliquidRequestError(`fundingHistory: unexpected response shape (${parsed.error.issues[0]?.message})`);
  }
  return parsed.data;
}
