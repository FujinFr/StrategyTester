// Transport contract of /api/memecoin/tokens.
import { z } from 'zod';

export const MintParams = z.object({ mint: z.string() /* TODO .refine(isAddress) */ });
export const ListTokensQuery = z.object({
  status: z.enum(['rejected', 'quarantined', 'watched', 'paper_eligible']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  cursor: z.string().optional(),
});
export type ListTokensQuery = z.infer<typeof ListTokensQuery>;
