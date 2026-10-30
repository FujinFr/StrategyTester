// Kept out of VerifyTweetForm.tsx: a component file must export only components (fast refresh).
import { z } from 'zod';

export const VerifyTweetSchema = z.object({
  url: z.url(),
  mint: z.string().optional(),
});
export type VerifyTweetValues = z.infer<typeof VerifyTweetSchema>;
