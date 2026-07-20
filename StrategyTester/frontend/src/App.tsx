import { useState } from 'react';
import { type BacktestRequest, type BacktestResponse } from './types';
import { runBacktest } from './api/client';
import StrategyForm from './ui/StrategyForm';

function App() {

  const [result, setResult] = useState<BacktestResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const handleRunBacktest = async (request: BacktestRequest) => {
    setLoading(true);
    setError(null);

    try {
      const resOfBacktest: BacktestResponse = await runBacktest(request);
      setResult(resOfBacktest);
    } catch (e) {
      setError((e instanceof Error ? e.message : String(e)));
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <h1>StrategyTester -- test your crypto strategy in seconds to perform the BEST</h1>

      {/* Je passe au form la fonction qu'il appellera == il va run le backtest avec les args du form */}
      <StrategyForm onRun={handleRunBacktest}/>

      <div className="loading">
        {loading && <p>Loading...</p>}
      </div>
      <div className="wieldError">
        {error && error}
      </div>
      <div className="showResults">
        {!error && result?.metrics.totalReturnPct.toFixed(2)}
      </div>
    </>
  )
}

export default App;
