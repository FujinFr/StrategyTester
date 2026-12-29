import { describe, expect, it } from 'vitest';
import { activeSpace, activeTab } from './navigation';

describe('activeSpace / activeTab', () => {
  it.each([
    ['/backtest', 'Backtest', 'Stratégie prédéfinie'],
    ['/backtest/', 'Backtest', 'Stratégie prédéfinie'],
    ['/backtest/rule', 'Backtest', 'Décrire en texte'],
    ['/backtest/compare', 'Backtest', 'Comparer des actifs'],
    ['/results', 'Backtest', null],
    ['/memecoin', 'Memecoins', 'Tokens'],
    ['/memecoin/tokens/abc', 'Memecoins', 'Tokens'],
    ['/memecoin/opportunities', 'Memecoins', 'Opportunités'],
    ['/memecoin/my-buys', 'Memecoins', 'Mes achats'],
    ['/memecoin/portfolio', 'Memecoins', 'Portefeuille paper'],
    ['/memecoin/positions/42', 'Memecoins', 'Portefeuille paper'],
    ['/Memecoin/Performance', 'Memecoins', 'Résultats paper'],
  ])('%s → %s, %s', (pathname, spaceLabel, tabLabel) => {
    const space = activeSpace(pathname);
    expect(space?.label).toBe(spaceLabel);
    expect(space && (activeTab(space, pathname)?.label ?? null)).toBe(tabLabel);
  });

  it.each(['/', '/compte', '/memecoins', '/memecoin-x'])('%s is outside both spaces', (pathname) => {
    expect(activeSpace(pathname)).toBeNull();
  });
});
