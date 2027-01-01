// "/backtest/history" — the backtests already run in this browser. Opening one runs it again: only its settings were kept.
import { useMutation } from '@tanstack/react-query';
import { useNavigate, type NavigateFunction } from 'react-router-dom';
import { Button, Card, ErrorMessage, Loader, PageHeader } from '@/common/components';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { useIsMounted } from '@/common/hooks/useIsMounted';
import { runRuleBacktest } from '../api/client';
import HistoryTable from '../components/HistoryTable';
import { useHistory, type History } from '../hooks/useHistory';
import type { BacktestReport, TestedStrategy } from '../types';
import { describeBacktestError } from '../utils/describe-backtest-error';

/** From this many tests, the best of them deserves a warning. */
const MANY_TESTS = 5;

export default function HistoryPage() {
  const { entries, remember, clear }: History = useHistory();
  const navigate: NavigateFunction = useNavigate();
  const isMounted: () => boolean = useIsMounted();
  const open = useMutation({
    mutationFn: runAgain,
    onSuccess: (report) => {
      remember(report); // its figures, and the day it was last run
      if (isMounted()) navigate('/results', { state: report });
    },
  });
  const error: ErrorDescription | null = open.error && describeBacktestError(open.error);

  if (entries.length === 0) {
    return (
      <PageHeader
        title="No past test yet"
        subtitle="Each backtest you run is listed here, in this browser only."
        actions={<Button onClick={() => navigate('/backtest')}>Run a backtest</Button>}
      />
    );
  }
  return (
    <div className="st-stack">
      <PageHeader
        title="Past tests"
        subtitle="Kept in this browser only. Opening one runs it again on the same period."
        actions={<Button variant="ghost" onClick={clear}>Clear the list</Button>}
      />
      <Loader active={open.isPending} label="Backtest running" />
      <ErrorMessage title={error?.title} message={error?.detail} />
      <Card title={`${entries.length} ${entries.length === 1 ? 'test' : 'tests'}`}>
        <div className="st-stack">
          {entries.length >= MANY_TESTS && <p>The more you try, the more likely the best one is luck. Check it on another period or asset before you believe it.</p>}
          <HistoryTable entries={entries} onOpen={({ tested }) => open.mutate(tested)} busy={open.isPending} />
        </div>
      </Card>
    </div>
  );
}

async function runAgain(tested: TestedStrategy): Promise<BacktestReport> {
  return { ...await runRuleBacktest({ ...tested.market, ruleJson: JSON.stringify(tested.rule) }), tested };
}
