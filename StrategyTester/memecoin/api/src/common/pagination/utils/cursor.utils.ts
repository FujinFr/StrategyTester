// Opaque pagination cursor: base64url of {"at": ISO date, "id": hex ObjectId, "o"?: sort order}, the sort key of the
// last row served. The client only echoes it back. A cursor that does not decode is a 400, never a 500.
// A list that can be read in either order writes its order into the cursor and checks it on the way back: replayed
// with the other order, the same key would silently page the wrong way.
import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import type { ICursor } from '../interfaces/cursor.interface';

const BASE64URL = /^[A-Za-z0-9_-]+$/;
const OBJECT_ID = /^[0-9a-f]{24}$/;

/** `order` only for a list readable in both orders; decodeCursor must then be given the same one. */
export function encodeCursor(at: Date, id: Types.ObjectId, order?: string): string {
  return Buffer.from(JSON.stringify({ at: at.toISOString(), id: id.toHexString(), o: order })).toString('base64url');
}

/** The cursor must carry exactly `order`: the same one when given, none when absent (400 otherwise, also for a cursor of a list read both ways replayed on a single-order list). */
export function decodeCursor(cursor: string, order?: string): ICursor {
  const parsed: unknown = parseJson(cursor);
  const { at, id, o } = (typeof parsed === 'object' && parsed !== null ? parsed : {}) as { at?: unknown; id?: unknown; o?: unknown };
  const date: Date | undefined = typeof at === 'string' ? new Date(at) : undefined;
  // the ISO round trip rejects every date that is not exactly what encodeCursor writes
  if (date === undefined || Number.isNaN(date.getTime()) || date.toISOString() !== at || typeof id !== 'string' || !OBJECT_ID.test(id)) {
    throw invalidCursor();
  }
  if (o !== order) {
    throw new BadRequestException('Cursor was issued for another list or order');
  }
  return { at: date, id: new Types.ObjectId(id) };
}

/** One query asks for `limit + 1` rows: the extra one only says there is a next page, and is not served. */
export function splitPage<T>(rows: T[], limit: number): { page: T[]; hasMore: boolean } {
  return { page: rows.slice(0, limit), hasMore: rows.length > limit };
}

function parseJson(cursor: string): unknown {
  if (!BASE64URL.test(cursor)) {
    throw invalidCursor();
  }
  try {
    return JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
  } catch {
    throw invalidCursor();
  }
}

function invalidCursor(): BadRequestException {
  return new BadRequestException('Invalid cursor');
}
