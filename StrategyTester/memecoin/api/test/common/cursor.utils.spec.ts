import { Types } from 'mongoose';
import { CursorMismatchError, InvalidCursorError } from '../../src/common/pagination/errors/pagination.errors';
import type { ICursor } from '../../src/common/pagination/interfaces/cursor.interface';
import { decodeCursor, encodeCursor, splitPage } from '../../src/common/pagination/utils/cursor.utils';

const b64 = (text: string): string => Buffer.from(text).toString('base64url');

describe('encodeCursor / decodeCursor', () => {
  it('round-trips the sort key of the last row exactly (date to the millisecond, ObjectId)', () => {
    const at = new Date('2026-12-15T10:20:30.456Z');
    const id = new Types.ObjectId('5f8f8c44b54764421b7156c3');
    const decoded: ICursor = decodeCursor(encodeCursor(at, id));
    expect(decoded.at.toISOString()).toBe(at.toISOString());
    expect(decoded.id.equals(id)).toBe(true);
  });

  it.each([
    ['not base64url', 'a+b/c='],
    ['not JSON', b64('{')],
    ['JSON null', b64('null')],
    ['a missing id', b64(JSON.stringify({ at: '2026-12-15T10:20:30.456Z' }))],
    ['an id that is not an ObjectId', b64(JSON.stringify({ at: '2026-12-15T10:20:30.456Z', id: 'xyz' }))],
    ['a date not written by encodeCursor', b64(JSON.stringify({ at: '2026-12-15', id: '5f8f8c44b54764421b7156c3' }))],
    ['a date that is not a string', b64(JSON.stringify({ at: 123, id: '5f8f8c44b54764421b7156c3' }))],
    ['an uppercase-hex id (encodeCursor writes lowercase)', b64(JSON.stringify({ at: '2026-12-15T10:20:30.456Z', id: '5F8F8C44B54764421B7156C3' }))],
    ['a JSON primitive', b64('42')],
    ['an impossible date', b64(JSON.stringify({ at: '2026-02-30T00:00:00.000Z', id: '5f8f8c44b54764421b7156c3' }))],
  ])('answers 400 on %s, never a 500', (_label, cursor) => {
    expect(() => decodeCursor(cursor)).toThrow(InvalidCursorError);
  });
});

describe('cursor bound to a sort order', () => {
  const at = new Date('2026-12-15T10:20:30.456Z');
  const id = new Types.ObjectId('5f8f8c44b54764421b7156c3');

  it('decodes a cursor read back in the order it was written for', () => {
    expect(decodeCursor(encodeCursor(at, id, 'desc'), 'desc').at.toISOString()).toBe(at.toISOString());
  });

  it('answers 400 when a cursor is replayed in the other order, instead of silently paging the wrong way', () => {
    expect(() => decodeCursor(encodeCursor(at, id, 'asc'), 'desc')).toThrow(CursorMismatchError);
    expect(() => decodeCursor(encodeCursor(at, id, 'desc'), 'asc')).toThrow(CursorMismatchError);
  });

  it('answers 400 when an order is expected and the cursor carries none', () => {
    expect(() => decodeCursor(encodeCursor(at, id), 'asc')).toThrow(CursorMismatchError);
  });

  it('answers 400 when a cursor carrying an order is replayed on a list that has a single one', () => {
    expect(() => decodeCursor(encodeCursor(at, id, 'asc'))).toThrow(CursorMismatchError);
  });

  it('answers 400 on an order that is not a string, whatever the list', () => {
    const cursor = b64(JSON.stringify({ at: at.toISOString(), id: id.toHexString(), o: 5 }));
    expect(() => decodeCursor(cursor)).toThrow(CursorMismatchError);
    expect(() => decodeCursor(cursor, 'asc')).toThrow(CursorMismatchError);
  });
});

describe('splitPage', () => {
  it('serves `limit` rows and says there is more when the extra row came back', () => {
    expect(splitPage([1, 2, 3], 2)).toEqual({ page: [1, 2], hasMore: true });
  });

  it('says there is no more when the query returned `limit` rows or fewer', () => {
    expect(splitPage([1, 2], 2)).toEqual({ page: [1, 2], hasMore: false });
    expect(splitPage([], 2)).toEqual({ page: [], hasMore: false });
  });
});
