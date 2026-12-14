// MongoDB duplicate key error (E11000): an insert that broke a unique index.
// Doc: https://www.mongodb.com/docs/manual/reference/error-codes/ (11000 DuplicateKey)
const DUPLICATE_KEY_CODE = 11000;

export function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === DUPLICATE_KEY_CODE;
}
