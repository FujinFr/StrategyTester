// A Solana address (mint, wallet): base58 that decodes to exactly 32 bytes. Delegated to @solana/addresses
// (already a dependency), which is stricter than a 32-44 characters regex: it also checks the decoded length.
import { isAddress } from '@solana/addresses';
import { buildMessage, ValidateBy } from 'class-validator';

export function IsSolanaAddress(): PropertyDecorator {
  return ValidateBy({
    name: 'isSolanaAddress',
    validator: {
      validate: (value: unknown): boolean => typeof value === 'string' && isAddress(value),
      defaultMessage: buildMessage((eachPrefix: string) => `${eachPrefix}$property must be a Solana address (base58, 32 bytes)`),
    },
  });
}
