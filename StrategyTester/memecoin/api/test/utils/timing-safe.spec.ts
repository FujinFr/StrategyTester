import { safeEqual } from '../../src/utils/timing-safe';

describe('safeEqual', () => {
  it('is true for equal strings, including non-ASCII ones', () => {
    expect(safeEqual('s3cret-'.repeat(6), 's3cret-'.repeat(6))).toBe(true);
    expect(safeEqual('clé-é', 'clé-é')).toBe(true);
  });

  it.each([
    ['a different string of the same length', 'abcd', 'abce'],
    ['a prefix', 'abc', 'abcd'],
    ['a longer string', 'abcde', 'abcd'],
    ['an empty string', '', 'abcd'],
    ['two strings that differ in case', 'ABCD', 'abcd'],
  ])('is false for %s, without throwing on a length mismatch', (_name, received, expected) => {
    expect(safeEqual(received, expected)).toBe(false);
  });

  it('is true for two empty strings (callers never pass an empty expected secret: env.ts requires 32 characters)', () => {
    expect(safeEqual('', '')).toBe(true);
  });
});
