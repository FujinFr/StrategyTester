import { useLocation, useNavigate, type Location, type NavigateFunction } from 'react-router-dom';
import type { BacktestReport } from '../types';
import { Button, Card, PageHeader } from '@/common/components';
import { downloadCsv } from '@/common/utils/csv';
import ConsistencyPanel from '../components/ConsistencyPanel';
import EquityChart from '../components/EquityChart';
import FollowStrategy from '../components/FollowStrategy';
import FundingPanel from '../components/FundingPanel';
import LuckPanel from '../components/LuckPanel';
import MetricsPanel from '../components/MetricsPanel';
import NextChecks from '../components/NextChecks';
import ReadingPanel from '../components/ReadingPanel';
import SaveStrategy from '../components/SaveStrategy';
import TradeTable from '../components/TradeTable';
import { toMarketFields } from '../utils/market';
import { describeTested, reportTitle } from '../utils/read-report';
import { tradesToCsv } from '../utils/trades-csv';

// "/results" — the report: what to make of it, equity curve, metrics, what to check next, then the details.
function ResultsPage() {
  const location: Location = useLocation();
  const navigate: NavigateFunction = useNavigate();
  const result = location.state as BacktestReport | null;

  if (!result) {
    return (
      <PageHeader
        title="No result to show"
        subtitle="A report shows right after a backtest. Your past tests can be opened again."
        actions={<Button onClick={() => navigate('/backtest/history')}>See past tests</Button>}
      />
    );
  }

  return (
    <div className="st-stack">
      <PageHeader
        title={reportTitle(result)}
        subtitle={result.tested && describeTested(result.tested)}
        actions={<Button variant="ghost" onClick={() => navigate('/backtest')}>New backtest</Button>}
      />
      <ReadingPanel result={result} />
      <Card title="Capital over time">
        <EquityChart equity={result.equity} trades={result.trades} holdingEquity={result.buyAndHold?.equity} />
      </Card>
      <MetricsPanel resultMetrics={result.metrics} holding={result.buyAndHold?.metrics} />
      {result.tested && <Card title="Check it further"><NextChecks rule={result.tested.rule} market={toMarketFields(result.tested.market)} /></Card>}
      {result.tested && <SaveStrategy rule={result.tested.rule} />}
      {result.tested && <FollowStrategy tested={result.tested} />}
      <ConsistencyPanel result={result} />
      <LuckPanel result={result} />
      {result.funding && <FundingPanel funding={result.funding} />}
      <Card title={`Trades (${result.trades.length})`}>
        <div className="st-stack">
          <TradeTable trades={result.trades} />
          {result.trades.length > 0 && (
            <div><Button variant="ghost" onClick={() => downloadCsv('trades.csv', tradesToCsv(result.trades))}>Download as CSV</Button></div>
          )}
        </div>
      </Card>
      <p className="st-label">A backtest measures a credible edge on the past, not a guarantee for the future.</p>
    </div>
  );
}

export default ResultsPage;
