import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { parseStrategy, runRuleBacktest } from '../api/client';
import MarketFields from '../components/MarketFields';
import RulePreview from '../components/RulePreview';
import type { BacktestResponse, MarketFieldsValue, ParsedRule } from '../types';
import { errorMessage } from '../utils/error-message';
import { defaultMarketFields, toMarketRequest, type MarketFieldErrors } from '../utils/market';

// "/backtest/rule" — Voie B: text → rule (local AI) → the user checks it → backtest → /results
function RuleBacktestPage() {
  // editing the text drops the shown rule: the user must never run a rule that no longer matches it
  const [text, setText] = useState<string>('');
  const [parsed, setParsed] = useState<ParsedRule | null>(null);
  const [market, setMarket] = useState<MarketFieldsValue>(defaultMarketFields);
  const [marketErrors, setMarketErrors] = useState<MarketFieldErrors>({});
  const [loading, setLoading] = useState<'parse' | 'run' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const navigate: NavigateFunction = useNavigate();

  const handleTranslate = async () => {
    setLoading('parse');
    setError(null);
    setParsed(null);
    try {
      setParsed(await parseStrategy(text));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(null);
    }
  };

  const handleRun = async () => {
    if (!parsed) return;
    const marketCheck: ReturnType<typeof toMarketRequest> = toMarketRequest(market);
    if (!marketCheck.ok) {
      setMarketErrors(marketCheck.errors);
      return;
    }
    setMarketErrors({});
    setLoading('run');
    setError(null);
    try {
      const result: BacktestResponse = await runRuleBacktest({ ...marketCheck.request, ruleJson: JSON.stringify(parsed.rule) });
      navigate('/results', { state: result });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(null);
    }
  };

  return (
    <>
      <h1>Describe your strategy</h1>
      <div className="card">
        <label>
          Strategy:
          <textarea
            id="strategyText"
            rows={4}
            maxLength={2000}
            value={text}
            onChange={(e) => { setText(e.target.value); setParsed(null); }}
            disabled={loading !== null}
            placeholder="Go long when the 10-day SMA crosses above the 30-day SMA and RSI(14) is below 70"
          />
        </label>
        <button onClick={handleTranslate} disabled={text.trim() === '' || loading !== null}>
          {loading === 'parse' ? 'Translating…' : 'Translate'}
        </button>
      </div>

      {parsed && (
        <>
          <RulePreview rule={parsed.rule} attempts={parsed.attempts} />
          <div className="card">
            <MarketFields value={market} onChange={setMarket} errors={marketErrors} disabled={loading !== null} />
            <button onClick={handleRun} disabled={loading !== null}>
              {loading === 'run' ? 'Running…' : 'Run backtest'}
            </button>
          </div>
        </>
      )}

      {error && <div className="wieldError" role="alert">{error}</div>}
    </>
  );
}

export default RuleBacktestPage;
