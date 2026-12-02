import { Link, Outlet } from 'react-router-dom';

// la bar de navigation (liens vers accueil et backtest)

// ICI TOUT EST VISIBLE QU'IMPORTE OU ON EST DANS L'APP ==> on ne modifie que l'outlet
function App() {
  return (
    <>
      <nav className="navbar">
        <Link to="/">Accueil</Link>
        <br></br>
        <Link to="/backtest">Backtest</Link>
        <br></br>
        <Link to="/backtest/rule">Backtest (texte)</Link>
        <br></br>
        <Link to="/memecoin">Memecoins</Link>
      </nav>
      <Outlet />
    </>
  );
}

export default App;
