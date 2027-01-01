import { useLocation, useNavigate, type Location, type NavigateFunction } from 'react-router-dom';
import { type BacktestResponse } from '../types';
import { Button, Card, PageHeader } from '@/common/components';
import { downloadCsv } from '@/common/utils/csv';
import { formatNumber } from '@/common/utils/format';
import ConsistencyPanel from '../components/ConsistencyPanel';
import EquityChart from '../components/EquityChart';
import FundingPanel from '../components/FundingPanel';
import LuckPanel from '../components/LuckPanel';
import MetricsPanel from '../components/MetricsPanel';
import TradeTable from '../components/TradeTable';
import { tradesToCsv } from '../utils/trades-csv';
import { versusHolding } from '../utils/versus-holding';

// "/results" — the report: final capital, equity curve, metrics, funding, consistency, luck, trades.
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
      <MetricsPanel resultMetrics={result.metrics} holding={result.buyAndHold?.metrics} />
      {result.funding && <FundingPanel funding={result.funding} />}
      <Card title="Capital over time">
        {result.buyAndHold && <p>{versusHolding(result.metrics, result.buyAndHold.metrics)}</p>}
        <EquityChart equity={result.equity} trades={result.trades} buyAndHold={result.buyAndHold} />
      </Card>
      <ConsistencyPanel result={result} />
      <LuckPanel result={result} />
      <Card title={`Trades (${result.trades.length})`}>
        <div className="st-stack">
          <TradeTable trades={result.trades} />
          {result.trades.length > 0 && (
            <div><Button variant="ghost" onClick={() => downloadCsv('trades.csv', tradesToCsv(result.trades))}>Download as CSV</Button></div>
          )}
        </div>
      </Card>
    </div>
  );
}

export default ResultsPage;
