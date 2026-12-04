import { Link, useLocation } from 'react-router-dom';
import { type BacktestResponse } from '../types';
import EquityChart from '../components/EquityChart';
import MetricsPanel from '../components/MetricsPanel';
import TradeTable from '../components/TradesTable';

// "/results" ==> affiche les resultats du backtest
function ResultsPage() {
  const location = useLocation();
  const result = location.state as BacktestResponse | null;

  const finalCapital = result?.equity[result.equity.length - 1]?.equity.toFixed(2) ?? 0.0;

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
      <h3 className='finalCapital'>FINAL CAPITAL: {finalCapital}</h3>
      <EquityChart equity={result.equity} />
      <MetricsPanel resultMetrics={result.metrics} />
      <TradeTable trades={result.trades} />
    </>
  );
}

export default ResultsPage;
