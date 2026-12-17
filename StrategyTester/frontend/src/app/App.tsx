import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { memecoinSection, type MemecoinSection } from './nav-sections';

// Layout shown on every page: the top bar, then the routed page in the content column.
function App() {
  const section: MemecoinSection | null = memecoinSection(useLocation().pathname);
  // Active class driven by the section, not by NavLink's own prefix match (see nav-sections.ts).
  const sectionClass = (name: MemecoinSection) => `st-nav__link${section === name ? ' active' : ''}`;
  return (
    <>
      <header className="st-nav">
        <nav className="st-nav__inner">
          <Link to="/" className="st-brand">
            <span className="st-brand__mark" aria-hidden="true" />
            StrategyTester
          </Link>
          <NavLink to="/backtest" end className="st-nav__link">Backtest</NavLink>
          <NavLink to="/backtest/rule" className="st-nav__link">Texte (IA)</NavLink>
          <Link to="/memecoin" className={sectionClass('tokens')} aria-current={section === 'tokens' ? 'page' : undefined}>Memecoins</Link>
          <Link to="/memecoin/portfolio" className={sectionClass('paper')} aria-current={section === 'paper' ? 'page' : undefined}>Paper</Link>
        </nav>
      </header>
      <main className="st-main">
        <Outlet />
      </main>
    </>
  );
}

export default App;
