import { describe, expect, it } from 'vitest';
import { activeSpace, activeTab } from './navigation';

describe('activeSpace / activeTab', () => {
  it.each([
    ['/backtest', 'Backtest', 'Ready-made'],
    ['/backtest/', 'Backtest', 'Ready-made'],
    ['/backtest/rule', 'Backtest', 'Your own words'],
    ['/backtest/compare', 'Backtest', 'Other assets'],
    ['/backtest/portfolio', 'Backtest', 'Combinations'],
    ['/backtest/live', 'Backtest', 'Followed'],
    ['/backtest/crowding', 'Backtest', 'Crowded'],
    ['/results', 'Backtest', 'Past tests'],
    ['/memecoin', 'Memecoins', 'New tokens'],
    ['/memecoin/tokens/abc', 'Memecoins', 'New tokens'],
    ['/memecoin/opportunities', 'Memecoins', 'Opportunities'],
    ['/memecoin/metas', 'Memecoins', 'Metas'],
    ['/memecoin/returns', 'Memecoins', 'After the verdict'],
    ['/memecoin/my-buys', 'Memecoins', 'My buys'],
    ['/memecoin/portfolio', 'Memecoins', 'Paper portfolio'],
    ['/memecoin/positions/42', 'Memecoins', 'Paper portfolio'],
    ['/Memecoin/Performance', 'Memecoins', 'Paper results'],
  ])('%s → %s, %s', (pathname, spaceLabel, tabLabel) => {
    const space = activeSpace(pathname);
    expect(space?.label).toBe(spaceLabel);
    expect(space && (activeTab(space, pathname)?.label ?? null)).toBe(tabLabel);
  });

  it.each(['/', '/account', '/memecoins', '/memecoin-x'])('%s is outside both spaces', (pathname) => {
    expect(activeSpace(pathname)).toBeNull();
  });
});
