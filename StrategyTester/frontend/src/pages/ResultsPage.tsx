import { Link, useLocation } from 'react-router-dom';
import { type BacktestResponse } from '../types';
import MetricsPanel from '../ui/MetricsPanel';
import TradeTable from '../ui/TradesTable';

// "/results" ==> affiche les resultats du backtest
function ResultsPage() {
  const location = useLocation();
  const result = location.state as BacktestResponse | null;

  if (!result) {
    return (
      <>
        <p>Aucun résultat à afficher.</p>
        <Link to="/backtest">Lancer un backtest</Link>
      </>
    );
  }

  // affiche ici
  return (
    <>
      <h1>Résultats</h1>
      <MetricsPanel resultMetrics={result.metrics} />
      <TradeTable trades={result.trades} />
    </>
  );
}

export default ResultsPage;
