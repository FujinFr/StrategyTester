import { describe, expect, it } from 'vitest';
import { HttpError } from '@/common/api/http';
import { isNotFound, mergePages } from './pages';

describe('pages utils', () => {
  it('mergePages: pages in order, each key once (first occurrence kept)', () => {
    const pages = [{ items: [{ k: 'a', v: 1 }, { k: 'b', v: 1 }] }, { items: [{ k: 'b', v: 2 }, { k: 'c', v: 1 }] }];
    const merged = mergePages(pages, (row) => row.k);
    expect(merged).toEqual([{ k: 'a', v: 1 }, { k: 'b', v: 1 }, { k: 'c', v: 1 }]);
    expect(mergePages([], (row: { k: string }) => row.k)).toEqual([]);
  });

  it('isNotFound: 404 and 400 only', () => {
    expect(isNotFound(new HttpError(404, ''))).toBe(true);
    expect(isNotFound(new HttpError(400, ''))).toBe(true);
    expect(isNotFound(new HttpError(500, ''))).toBe(false);
    expect(isNotFound(new Error('x'))).toBe(false);
  });
});
