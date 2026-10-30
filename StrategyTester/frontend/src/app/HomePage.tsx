import { Link } from 'react-router-dom';

// la ou on atterit avce "/"
function HomePage() {
  return (
    <>
      <h1>StrategyTester</h1>
      <h3>test your crypto strategy in seconds to perform the BEST</h3>
      <Link to="/backtest">Lancer un backtest</Link>
    </>
  );
}

export default HomePage;
