import { describe, expect, it } from 'vitest';
import { queryString } from './query-string';

describe('queryString', () => {
  it('no defined value → empty string, not a lone "?"', () => {
    expect(queryString({})).toBe('');
    expect(queryString({ status: undefined, cursor: undefined })).toBe('');
  });

  it('keeps the defined values in order and skips the undefined ones', () => {
    expect(queryString({ status: 'open', cursor: undefined, limit: 200 })).toBe('?status=open&limit=200');
  });

  it('encodes what would otherwise change the query', () => {
    expect(queryString({ cursor: 'a+b/c=&x' })).toBe('?cursor=a%2Bb%2Fc%3D%26x');
  });

  it('keeps 0 and the empty string (defined, so sent)', () => {
    expect(queryString({ limit: 0, q: '' })).toBe('?limit=0&q=');
  });
});
