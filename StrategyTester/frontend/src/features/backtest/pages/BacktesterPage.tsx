import { useState } from 'react';
import { type BacktestRequest, type BacktestResponse } from '../types';
import { runBacktest } from '../api/client';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { describeBacktestError } from '../utils/describe-backtest-error';
import StrategyForm from '../components/StrategyForm';
import { useNavigate } from 'react-router-dom';
import { Card, ErrorMessage, Loader, PageHeader } from '@/common/components';

// "/backtest"
// page avec le form ET le bouton pour run le submit
function BacktesterPage() {

  const [error, setError] = useState<ErrorDescription | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const navigate = useNavigate();

  // appelle le backtestser en JAVA
  const handleRunBacktest = async (request: BacktestRequest) => {
    setLoading(true);
    setError(null);

    try {
      const resOfBacktest: BacktestResponse = await runBacktest(request);
      // envoie les resultats a la page dediee
      navigate('/results', { state: resOfBacktest });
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
        overline="Voie A · stratégie prédéfinie"
        title="Nouveau backtest"
        subtitle="Choisissez l'actif, la période et les réglages ; le moteur rejoue la stratégie barre par barre."
      />
      <Card title="Paramètres">
        <StrategyForm onRun={handleRunBacktest} loading={loading} />
      </Card>
      <Loader active={loading} label="Backtest en cours" />
      <ErrorMessage title={error?.title} message={error?.detail} />
    </div>
  )
}

export default BacktesterPage;
