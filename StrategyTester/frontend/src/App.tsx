import { useState } from 'react';
import { type BacktestResponse } from './types';
import { runBacktest } from './api/client';

function App() {

  const [result, setResult] = useState<BacktestResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const handleRunBacktest = async () => {
    setLoading(true);
    setError(null);

    try {
      const resOfBacktest: BacktestResponse = await runBacktest(
        {
          strategyId:0,
          params:[10, 50],
          initialCapital:10000,
          feeBps:10,
          beginTime:0,
          endTime:1893456000
        }
      );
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

      <button onClick={handleRunBacktest}>Run your backtest</button>
      <div className="loading">
        {loading && <p>Loading...</p>}
      </div>
      <div className="wieldError">
        {error && error}
      </div>
      <div className="showResults">
        {!error && result?.metrics.totalReturnPct}
      </div>
    </>
  )
}

export default App;
