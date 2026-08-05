import { useState } from 'react';
import { type BacktestRequest, type BacktestResponse } from './types';
import { runBacktest } from './api/client';
import StrategyForm from './ui/StrategyForm';
import MetricsPanel from './ui/MetricsPanel';
import TradeTable from './ui/TradesTable';

function App() {

  const [result, setResult] = useState<BacktestResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  // appelle le backtestser en JAVA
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
      <h1>StrategyTester</h1>
      <h3>test your crypto strategy in seconds to perform the BEST</h3>

      {/* Je passe au form la fonction qu'il appellera == il va run le backtest avec les args du form */}
      <StrategyForm onRun={handleRunBacktest}/>

      <div className="loading">
        {loading && <p>Loading...</p>}
      </div>
      <div className="wieldError">
        {error && error}
      </div>
      <div className="showResults">
        {result && <MetricsPanel resultMetrics={result.metrics} />}
        {result && <TradeTable trades={result.trades} />}
      </div>
    </>
  )
}

export default App;
