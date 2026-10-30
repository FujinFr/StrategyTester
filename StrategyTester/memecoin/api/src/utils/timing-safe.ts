// Constant-time string comparison (secrets, tokens). timingSafeEqual needs equal lengths:
// hash both sides with SHA-256 first. Doc: https://nodejs.org/api/crypto.html#cryptotimingsafeequala-b
import { createHash, timingSafeEqual } from 'node:crypto';

export function safeEqual(received: string, expected: string): boolean {
  void [createHash, timingSafeEqual, received, expected];
  throw new Error('TODO safeEqual');
}
