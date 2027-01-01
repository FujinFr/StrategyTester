import { useState } from 'react';
import type { BacktestReport, BacktestResponse } from '../types';
import { runBacktest, runRuleBacktest } from '../api/client';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { useIsMounted } from '@/common/hooks/useIsMounted';
import { useHistory, type History } from '../hooks/useHistory';
import type { PresetRun } from '../utils/backtest-form';
import { describeBacktestError } from '../utils/describe-backtest-error';
import StrategyForm from '../components/StrategyForm';
import { useNavigate, type NavigateFunction } from 'react-router-dom';
import { ErrorMessage, Loader, PageHeader } from '@/common/components';

// "/backtest"
// page avec le form ET le bouton pour run le submit
function BacktesterPage() {

  const [error, setError] = useState<ErrorDescription | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const navigate: NavigateFunction = useNavigate();
  const isMounted: () => boolean = useIsMounted();
  const { remember }: History = useHistory();

  const handleRunBacktest = async ({ request, tested }: PresetRun) => {
    setLoading(true);
    setError(null);

    try {
      const resOfBacktest: BacktestResponse = await ('ruleJson' in request ? runRuleBacktest(request) : runBacktest(request));
      const report: BacktestReport = { ...resOfBacktest, tested };
      remember(report);
      // envoie les resultats a la page dediee
      if (isMounted()) navigate('/results', { state: report });
    } catch (e) {
      setError(describeBacktestError(e));
    } finally {
      setLoading(false);
    }
  }

  // si ca a marche ==> va vers la page des results
  // si ca a rate ==> va affichicher l'erreur (ou le loading si ca charge toujours)
  return (
    <div className="st-stack">
      <PageHeader
        title="Test a ready-made strategy"
        subtitle="Pick a strategy and a market. It is replayed candle by candle, and never sees what comes next."
      />
      <StrategyForm onRun={handleRunBacktest} loading={loading} />
      <Loader active={loading} label="Backtest running" />
      <ErrorMessage title={error?.title} message={error?.detail} />
    </div>
  )
}

export default BacktesterPage;
