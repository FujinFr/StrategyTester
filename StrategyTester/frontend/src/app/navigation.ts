// The map of the app: two spaces, and the pages of each one. The top bar is drawn from it.
export interface NavTab {
  label: string;
  to: string;
  /** Pages reached from this tab, that live under another path. */
  also?: readonly string[];
  /** Said before this tab: it opens a group, which runs until the next one. */
  group?: string;
}

export interface NavSpace {
  label: string;
  /** Where the space opens. */
  to: string;
  /** Every path of the space. */
  prefixes: readonly string[];
  tabs: readonly NavTab[];
}

export const SPACES: readonly NavSpace[] = [
  {
    label: 'Backtest',
    to: '/backtest',
    prefixes: ['/backtest', '/results'],
    tabs: [
      { group: 'Test', label: 'Ready-made', to: '/backtest' },
      { label: 'Your own words', to: '/backtest/rule' },
      { label: 'Regular buys', to: '/backtest/dca' },
      { group: 'Check', label: 'Robustness', to: '/backtest/robustness' },
      { label: 'Other assets', to: '/backtest/compare' },
      { label: 'Combinations', to: '/backtest/portfolio' },
      { label: 'Past tests', to: '/backtest/history', also: ['/results'] },
      { group: 'Watch', label: 'Followed', to: '/backtest/live' },
      { label: 'Crowded', to: '/backtest/crowding' },
    ],
  },
  {
    label: 'Memecoins',
    to: '/memecoin',
    prefixes: ['/memecoin'],
    tabs: [
      { group: 'Find', label: 'New tokens', to: '/memecoin', also: ['/memecoin/tokens'] },
      { label: 'Opportunities', to: '/memecoin/opportunities' },
      { label: 'Metas', to: '/memecoin/metas' },
      { group: 'Follow', label: 'My buys', to: '/memecoin/my-buys' },
      { group: 'Simulate', label: 'Paper portfolio', to: '/memecoin/portfolio', also: ['/memecoin/positions'] },
      { label: 'Paper results', to: '/memecoin/performance' },
      { label: 'After the verdict', to: '/memecoin/returns' },
    ],
  },
];

/** The space `pathname` belongs to, or null (home, account). Case-insensitive, like React Router's own matching. */
export function activeSpace(pathname: string): NavSpace | null {
  const path: string = pathname.toLowerCase();
  return SPACES.find(({ prefixes }) => prefixes.some((prefix) => isUnder(path, prefix))) ?? null;
}

/** The tab `pathname` is under. The root of a space is a prefix of all its pages, so it only counts for itself. */
export function activeTab(space: NavSpace, pathname: string): NavTab | null {
  const path: string = pathname.toLowerCase().replace(/\/+$/, '');
  return space.tabs.find(({ to, also = [] }) => (
    (to === space.to ? path === to : isUnder(path, to)) || also.some((prefix) => isUnder(path, prefix))
  )) ?? null;
}

/** `/memecoin` or `/memecoin/...`, never `/memecoins`. */
function isUnder(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}
