import { z } from 'zod';

export const VerifyTweetBody = z.object({ url: z.url(), mint: z.string().optional() });
