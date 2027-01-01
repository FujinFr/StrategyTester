import { useState } from 'react';
import { type BacktestRequest, type BacktestResponse } from '../types';
import { runBacktest } from '../api/client';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { useIsMounted } from '@/common/hooks/useIsMounted';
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

  const handleRunBacktest = async (request: BacktestRequest) => {
    setLoading(true);
    setError(null);

    try {
      const resOfBacktest: BacktestResponse = await runBacktest(request);
      // envoie les resultats a la page dediee
      if (isMounted()) navigate('/results', { state: resOfBacktest });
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
        title="New backtest"
        subtitle="Choose the asset, the period and the settings; the engine replays the strategy candle by candle."
      />
      <StrategyForm onRun={handleRunBacktest} loading={loading} />
      <Loader active={loading} label="Backtest running" />
      <ErrorMessage title={error?.title} message={error?.detail} />
    </div>
  )
}

export default BacktesterPage;
