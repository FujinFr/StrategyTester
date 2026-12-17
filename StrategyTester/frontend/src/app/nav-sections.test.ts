import { describe, expect, it } from 'vitest';
import { memecoinSection } from './nav-sections';

describe('memecoinSection', () => {
  it.each([
    ['/memecoin', 'tokens'],
    ['/memecoin/tokens/abc', 'tokens'],
    ['/memecoin/my-buys', 'tokens'],

    ['/memecoin/portfolio', 'paper'],
    ['/memecoin/positions/42', 'paper'],
    ['/memecoin/performance', 'paper'],
    ['/Memecoin/Portfolio', 'paper'],
    ['/MEMECOIN', 'tokens'],
  ])('%s belongs to %s', (pathname, section) => {
    expect(memecoinSection(pathname)).toBe(section);
  });

  it.each(['/', '/backtest', '/memecoins', '/memecoin-x'])('%s is outside the memecoin pages', (pathname) => {
    expect(memecoinSection(pathname)).toBeNull();
  });
});
