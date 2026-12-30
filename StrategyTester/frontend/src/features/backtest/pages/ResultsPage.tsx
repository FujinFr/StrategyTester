import { useLocation, useNavigate, type Location, type NavigateFunction } from 'react-router-dom';
import { type BacktestResponse } from '../types';
import { Button, Card, PageHeader } from '@/common/components';
import { formatNumber } from '@/common/utils/format';
import ConsistencyPanel from '../components/ConsistencyPanel';
import EquityChart from '../components/EquityChart';
import MetricsPanel from '../components/MetricsPanel';
import TradeTable from '../components/TradeTable';

// "/results" — the report: final capital, equity curve, metrics, consistency, trades.
function ResultsPage() {
  const location: Location = useLocation();
  const navigate: NavigateFunction = useNavigate();
  const result = location.state as BacktestResponse | null;

  if (!result) {
    return (
      <PageHeader
        title="No result to show"
        subtitle="Reports are not kept: they show right after a backtest."
        actions={<Button onClick={() => navigate('/backtest')}>Run a backtest</Button>}
      />
    );
  }

  const finalCapital = result.equity[result.equity.length - 1]?.equity ?? NaN // no .at(): Safari < 15.4;

  return (
    <div className="st-stack">
      <PageHeader
        title={`Final capital: ${formatNumber(finalCapital)}`}
        subtitle="A backtest measures a credible edge on the past, not a guarantee for the future."
        actions={<Button variant="ghost" onClick={() => navigate('/backtest')}>New backtest</Button>}
      />
      <MetricsPanel resultMetrics={result.metrics} />
      <Card title="Capital over time">
        <EquityChart equity={result.equity} trades={result.trades} />
      </Card>
      <ConsistencyPanel result={result} />
      <Card title={`Trades (${result.trades.length})`}>
        <TradeTable trades={result.trades} />
      </Card>
    </div>
  );
}

export default ResultsPage;
