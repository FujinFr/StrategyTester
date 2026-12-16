import { Link, NavLink, Outlet } from 'react-router-dom';

// Layout shown on every page: the top bar, then the routed page in the content column.
function App() {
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
          <NavLink to="/memecoin" end className="st-nav__link">Memecoins</NavLink>
          <NavLink to="/memecoin/portfolio" className="st-nav__link">Paper</NavLink>
        </nav>
      </header>
      <main className="st-main">
        <Outlet />
      </main>
    </>
  );
}

export default App;
