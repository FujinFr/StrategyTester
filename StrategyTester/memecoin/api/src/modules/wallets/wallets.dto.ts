import { z } from 'zod';

export const WalletBody = z.object({ address: z.string() /* TODO .refine(isAddress) */ });
export const WalletParams = WalletBody;
