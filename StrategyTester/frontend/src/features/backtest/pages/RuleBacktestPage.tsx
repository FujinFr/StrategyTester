import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { Stack, TextField } from '@mui/material';
import { Button, Card, ErrorMessage, Loader, PageHeader } from '@/common/components';
import { parseStrategy, runRuleBacktest } from '../api/client';
import MarketFields from '../components/MarketFields';
import RulePreview from '../components/RulePreview';
import type { BacktestResponse, MarketFieldsValue, ParsedRule } from '../types';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { describeBacktestError } from '../utils/describe-backtest-error';
import { defaultMarketFields, toMarketRequest, type MarketFieldErrors } from '../utils/market';

// "/backtest/rule" — Voie B: text → rule (local AI) → the user checks it → backtest → /results
function RuleBacktestPage() {
  // editing the text drops the shown rule: the user must never run a rule that no longer matches it
  const [text, setText] = useState<string>('');
  const [parsed, setParsed] = useState<ParsedRule | null>(null);
  const [market, setMarket] = useState<MarketFieldsValue>(defaultMarketFields);
  const [loading, setLoading] = useState<'parse' | 'run' | null>(null);
  const [error, setError] = useState<ErrorDescription | null>(null);
  const [marketErrors, setMarketErrors] = useState<MarketFieldErrors>({});
  const navigate: NavigateFunction = useNavigate();

  const handleTranslate = async () => {
    setLoading('parse');
    setError(null);
    setParsed(null);
    try {
      setParsed(await parseStrategy(text));
    } catch (e) {
      setError(describeBacktestError(e));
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
      setError(describeBacktestError(e));
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="st-stack">
      <PageHeader
        title="Describe your strategy"
        subtitle="The AI turns it into a rule; you check it before running the backtest."
      />
      <Card title="Strategy">
        <Stack spacing={2}>
          <TextField
            id="strategyText"
            label="Your strategy, in one sentence"
            multiline
            minRows={4}
            value={text}
            onChange={(e) => { setText(e.target.value); setParsed(null); }}
            disabled={loading !== null}
            placeholder="Long when the SMA 10 crosses above the SMA 30 and the RSI(14) is under 70"
            slotProps={{ htmlInput: { maxLength: 2000 }, inputLabel: { shrink: true } }}
          />
          <div>
            <Button onClick={handleTranslate} disabled={text.trim() === ''} busy={loading !== null}>
              {loading === 'parse' ? 'Translating…' : 'Translate'}
            </Button>
          </div>
        </Stack>
      </Card>

      <Loader active={loading !== null} label={loading === 'parse' ? 'Translating' : 'Backtest running'} />

      {parsed && (
        <>
          <RulePreview rule={parsed.rule} attempts={parsed.attempts} />
          <Card title="Market">
            <Stack spacing={2}>
              <MarketFields value={market} onChange={setMarket} errors={marketErrors} disabled={loading !== null} />
              <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                <Button onClick={handleRun} busy={loading !== null}>
                  {loading === 'run' ? 'Backtest running…' : 'Run the backtest'}
                </Button>
                <Button variant="ghost" onClick={() => navigate('/backtest/compare', { state: { rule: parsed.rule } })} busy={loading !== null}>
                  Compare several assets
                </Button>
                <Button variant="ghost" onClick={() => navigate('/backtest/portfolio', { state: { rule: parsed.rule } })} busy={loading !== null}>
                  Combine with other strategies
                </Button>
                <Button variant="ghost" onClick={() => navigate('/backtest/robustness', { state: { rule: parsed.rule } })} busy={loading !== null}>
                  Test its robustness
                </Button>
              </Stack>
            </Stack>
          </Card>
        </>
      )}

      <ErrorMessage title={error?.title} message={error?.detail} />
    </div>
  );
}

export default RuleBacktestPage;
