// TopBar — the brand, the two spaces of the app (signed-in users only), the way to the account, and under them the pages of
// the open space.
import { Fragment, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSession } from '@/features/account/hooks/useSession';
import { activeSpace, activeTab, SPACES, type NavSpace, type NavTab } from './navigation';

export function TopBar() {
  const { pathname }: { pathname: string } = useLocation();
  const { data: user } = useSession();
  const space: NavSpace | null = user ? activeSpace(pathname) : null;
  return (
    <header className="st-nav">
      <nav className="st-nav__row" aria-label="Spaces">
        <Link to="/" className="st-brand">
          <BrandMark />
          <span className="st-brand__name">StrategyTester</span>
        </Link>
        {user && SPACES.map((item) => (
          <Link key={item.to} to={item.to} className={`st-space-link${item === space ? ' active' : ''}`} aria-current={item === space ? 'true' : undefined}>
            {item.label}
          </Link>
        ))}
        {user !== undefined && <AccountLink isSignedIn={user !== null} pathname={pathname} />}
      </nav>
      {space && <SpaceTabs space={space} pathname={pathname} />}
    </header>
  );
}

function SpaceTabs({ space, pathname }: { space: NavSpace; pathname: string }) {
  const tab: NavTab | null = activeTab(space, pathname);
  const row = useRef<HTMLElement>(null);
  // on a phone the row is wider than the screen: bring the current tab to its middle
  useEffect(() => {
    const current: HTMLElement | null | undefined = row.current?.querySelector<HTMLElement>('.active');
    if (row.current && current) row.current.scrollLeft = current.offsetLeft - row.current.offsetLeft - (row.current.clientWidth - current.offsetWidth) / 2;
  }, [tab]);
  return (
    <nav ref={row} className="st-nav__row st-nav__row--tabs" aria-label={space.label}>
      {space.tabs.map((item) => (
        <Fragment key={item.to}>
          {item.group && <span className="st-tab-group">{item.group}</span>}
          <Link to={item.to} className={`st-tab-link${item === tab ? ' active' : ''}`} aria-current={item === tab ? 'page' : undefined}>
            {item.label}
          </Link>
        </Fragment>
      ))}
    </nav>
  );
}

function AccountLink({ isSignedIn, pathname }: { isSignedIn: boolean; pathname: string }) {
  const to: string = isSignedIn ? '/account' : '/sign-in';
  const isCurrent: boolean = pathname.toLowerCase().replace(/\/+$/, '') === to;
  return (
    <Link to={to} className={`st-space-link st-space-link--end${isCurrent ? ' active' : ''}`} aria-current={isCurrent ? 'page' : undefined}>
      {isSignedIn ? 'Account' : 'Sign in'}
    </Link>
  );
}

/** Known on the left, not known yet on the right: the same drawing as public/favicon.svg. */
function BrandMark() {
  return (
    <svg className="st-brand__mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="6" fill="#ffffff" stroke="#2b1a10" strokeWidth="2" />
      <path d="M18 1h7a6 6 0 0 1 6 6v18a6 6 0 0 1-6 6h-7z" fill="#2b1a10" />
      <path d="M5 22l5-7 4 3 4-8" fill="none" stroke="#7a4a21" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
