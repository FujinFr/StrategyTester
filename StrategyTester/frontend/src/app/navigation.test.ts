import { describe, expect, it } from 'vitest';
import { activeSpace, activeTab } from './navigation';

describe('activeSpace / activeTab', () => {
  it.each([
    ['/backtest', 'Backtest', 'Preset strategy'],
    ['/backtest/', 'Backtest', 'Preset strategy'],
    ['/backtest/rule', 'Backtest', 'Describe in words'],
    ['/backtest/compare', 'Backtest', 'Compare assets'],
    ['/backtest/portfolio', 'Backtest', 'Combine strategies'],
    ['/backtest/crowding', 'Backtest', 'Crowded positions'],
    ['/results', 'Backtest', null],
    ['/memecoin', 'Memecoins', 'Tokens'],
    ['/memecoin/tokens/abc', 'Memecoins', 'Tokens'],
    ['/memecoin/opportunities', 'Memecoins', 'Opportunities'],
    ['/memecoin/metas', 'Memecoins', 'Metas'],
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
