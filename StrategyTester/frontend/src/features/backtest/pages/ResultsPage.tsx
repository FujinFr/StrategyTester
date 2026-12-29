import { useLocation, useNavigate, type Location, type NavigateFunction } from 'react-router-dom';
import { type BacktestResponse } from '../types';
import { Button, Card, PageHeader } from '@/common/components';
import { formatNumber } from '@/common/utils/format';
import EquityChart from '../components/EquityChart';
import MetricsPanel from '../components/MetricsPanel';
import TradeTable from '../components/TradeTable';

// "/results" — the report: final capital, equity curve, metrics, trades.
function ResultsPage() {
  const location: Location = useLocation();
  const navigate: NavigateFunction = useNavigate();
  const result = location.state as BacktestResponse | null;

  if (!result) {
    return (
      <PageHeader
        title="Aucun résultat à afficher"
        subtitle="Un rapport n'est pas conservé : il s'affiche juste après un backtest."
        actions={<Button onClick={() => navigate('/backtest')}>Lancer un backtest</Button>}
      />
    );
  }

  const finalCapital = result.equity[result.equity.length - 1]?.equity ?? NaN // no .at(): Safari < 15.4;

  return (
    <div className="st-stack">
      <PageHeader
        title={`Capital final : ${formatNumber(finalCapital)}`}
        subtitle="Un backtest mesure un avantage crédible sur le passé, pas une garantie future."
        actions={<Button variant="ghost" onClick={() => navigate('/backtest')}>Nouveau backtest</Button>}
      />
      <MetricsPanel resultMetrics={result.metrics} />
      <Card title="Capital au fil du temps">
        <EquityChart equity={result.equity} trades={result.trades} />
      </Card>
      <Card title={`Trades (${result.trades.length})`}>
        <TradeTable trades={result.trades} />
      </Card>
    </div>
  );
}

export default ResultsPage;
