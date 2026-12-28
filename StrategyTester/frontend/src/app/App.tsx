import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { memecoinSection, type MemecoinSection } from './nav-sections';

// Layout shown on every page: the top bar, then the routed page in the content column.
function App() {
  const section: MemecoinSection | null = memecoinSection(useLocation().pathname);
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
          <NavLink to="/backtest/compare" className="st-nav__link">Comparer</NavLink>
          <NavLink to="/backtest/portfolio" className="st-nav__link">Combiner</NavLink>
          <SectionLink to="/memecoin" active={section === 'tokens'}>Memecoins</SectionLink>
          <SectionLink to="/memecoin/portfolio" active={section === 'paper'}>Paper</SectionLink>
        </nav>
      </header>
      <main className="st-main">
        <Outlet />
      </main>
    </>
  );
}

// A top-bar link lit by the memecoin section, not by NavLink's own prefix match (see nav-sections.ts).
function SectionLink({ to, active, children }: { to: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link to={to} className={`st-nav__link${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}>
      {children}
    </Link>
  );
}

export default App;
