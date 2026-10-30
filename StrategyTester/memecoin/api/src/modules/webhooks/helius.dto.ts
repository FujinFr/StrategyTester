// Helius "enhanced" webhook payload (https://www.helius.dev/docs/webhooks) — UNTRUSTED data:
// validate only the fields used. Log a real payload before trusting this shape.
import { z } from 'zod';

export const HeliusEvent = z.object({
  signature: z.string(),
  feePayer: z.string(),
  timestamp: z.number(),
  nativeTransfers: z.array(z.object({ fromUserAccount: z.string(), toUserAccount: z.string(), amount: z.number() })),
  tokenTransfers: z.array(z.object({
    fromUserAccount: z.string(), toUserAccount: z.string(), mint: z.string(), tokenAmount: z.number(),
  })),
});
export const HeliusWebhookBody = z.array(HeliusEvent);
export type HeliusEvent = z.infer<typeof HeliusEvent>;
