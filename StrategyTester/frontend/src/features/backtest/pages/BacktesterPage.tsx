import { useState } from 'react';
import { type BacktestRequest, type BacktestResponse } from '../types';
import { runBacktest } from '../api/client';
import { errorMessage } from '../utils/error-message';
import StrategyForm from '../components/StrategyForm';
import { useNavigate } from 'react-router-dom';

// "/backtest"
// page avec le form ET le bouton pour run le submit
function BacktesterPage() {

  const [error, setError] = useState<string | null>(null);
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
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  // si ca a marche ==> va vers la page des results
  // si ca a rate ==> va affichicher l'erreur (ou le loading si ca charge toujours)
  return (
    <>
      <h1>StrategyTester</h1>
      <h3>test your crypto strategy in seconds to perform the BEST</h3>

      {/* Je passe au form la fonction qu'il appellera == il va run le backtest avec les args du form */}
      <StrategyForm onRun={handleRunBacktest} loading={loading}/>

      <div className="loading">
        {loading && <p>Loading...</p>}
      </div>
      <div className="wieldError" role="alert">
        {error && error}
      </div>
    </>
  )
}

export default BacktesterPage;
