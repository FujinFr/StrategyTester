// Constant-time string comparison (secrets, tokens). timingSafeEqual needs equal lengths:
// hash both sides with SHA-256 first, which also hides the length of the expected secret.
// Doc: https://nodejs.org/api/crypto.html#cryptotimingsafeequala-b
import { createHash, timingSafeEqual } from 'node:crypto';

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

export function safeEqual(received: string, expected: string): boolean {
  return timingSafeEqual(sha256(received), sha256(expected));
}
