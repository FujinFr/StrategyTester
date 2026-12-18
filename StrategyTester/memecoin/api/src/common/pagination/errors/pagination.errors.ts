/** The cursor does not decode (not base64url, not the JSON written by `encodeCursor`) → 400. */
export class InvalidCursorError extends Error {
  constructor() {
    super('Invalid cursor');
    this.name = 'InvalidCursorError';
  }
}

/** The cursor decodes, but was issued for another list or another sort order → 400. */
export class CursorMismatchError extends Error {
  constructor() {
    super('Cursor was issued for another list or order');
    this.name = 'CursorMismatchError';
  }
}
