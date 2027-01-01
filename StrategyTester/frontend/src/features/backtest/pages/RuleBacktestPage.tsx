import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { Stack, TextField } from '@mui/material';
import { Button, Card, ErrorMessage, Loader, PageHeader } from '@/common/components';
import { useIsMounted } from '@/common/hooks/useIsMounted';
import { parseStrategy, runRuleBacktest } from '../api/client';
import MarketFields from '../components/MarketFields';
import RuleJsonField from '../components/RuleJsonField';
import RulePreview from '../components/RulePreview';
import type { BacktestResponse, MarketFieldsValue, ParsedRule, Rule } from '../types';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { describeBacktestError } from '../utils/describe-backtest-error';
import { defaultMarketFields, toMarketRequest, type MarketFieldErrors } from '../utils/market';
import { parseRuleText, ruleToText, type RuleTextResult } from '../utils/rule-text';

// "/backtest/rule" — Voie B: text → rule (local AI) → the user checks it, corrects it or writes it → backtest → /results
function RuleBacktestPage() {
  const [text, setText] = useState<string>('');
  // the rule as JSON text, written by the AI or by the user: the only source of what is shown and run
  const [json, setJson] = useState<string>('');
  /** Null once the user wrote or changed the rule: it is theirs, no longer the translation of the sentence. */
  const [attempts, setAttempts] = useState<number | null>(null);
  const [market, setMarket] = useState<MarketFieldsValue>(defaultMarketFields);
  const [loading, setLoading] = useState<'parse' | 'run' | null>(null);
  const [error, setError] = useState<ErrorDescription | null>(null);
  const [marketErrors, setMarketErrors] = useState<MarketFieldErrors>({});
  const navigate: NavigateFunction = useNavigate();
  const isMounted: () => boolean = useIsMounted();

  const check: RuleTextResult | null = json.trim() === '' ? null : parseRuleText(json);
  const rule: Rule | null = check?.ok ? check.rule : null;

  const translateLabel: string = json.trim() !== '' && attempts === null ? 'Translate and replace my rule' : 'Translate';

  // a translation must match its sentence; a rule written by the user is never thrown away
  const handleText = (value: string) => {
    setText(value);
    if (attempts !== null) setJson('');
  };

  const handleJson = (value: string) => {
    setJson(value);
    setAttempts(null);
    setError(null);
  };

  const handleTranslate = async () => {
    setLoading('parse');
    setError(null);
    try {
      const parsed: ParsedRule = await parseStrategy(text);
      setJson(ruleToText(parsed.rule));
      setAttempts(parsed.attempts);
    } catch (e) {
      setError(describeBacktestError(e));
    } finally {
      setLoading(null);
    }
  };

  const handleRun = async () => {
    if (!rule) return;
    const marketCheck: ReturnType<typeof toMarketRequest> = toMarketRequest(market);
    if (!marketCheck.ok) {
      setMarketErrors(marketCheck.errors);
      return;
    }
    setMarketErrors({});
    setLoading('run');
    setError(null);
    try {
      const result: BacktestResponse = await runRuleBacktest({ ...marketCheck.request, ruleJson: json });
      if (isMounted()) navigate('/results', { state: result });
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
        subtitle="The AI turns it into a rule; you check it, and correct it if needed, before running the backtest."
      />
      <Card title="Strategy">
        <Stack spacing={2}>
          <TextField
            id="strategyText"
            label="Your strategy, in one sentence"
            multiline
            minRows={4}
            value={text}
            onChange={(e) => handleText(e.target.value)}
            disabled={loading !== null}
            placeholder="Long when the SMA 10 crosses above the SMA 30 and the RSI(14) is under 70"
            slotProps={{ htmlInput: { maxLength: 2000 }, inputLabel: { shrink: true } }}
          />
          <div>
            <Button onClick={handleTranslate} disabled={text.trim() === ''} busy={loading !== null}>
              {loading === 'parse' ? 'Translating…' : translateLabel}
            </Button>
          </div>
          <RuleJsonField value={json} onChange={handleJson} error={check?.ok === false ? check.error : undefined} disabled={loading !== null} />
        </Stack>
      </Card>

      <Loader active={loading !== null} label={loading === 'parse' ? 'Translating' : 'Backtest running'} />

      {rule && (
        <>
          <RulePreview rule={rule} attempts={attempts ?? 1} withJson={false} />
          <Card title="Market">
            <Stack spacing={2}>
              <MarketFields value={market} onChange={setMarket} errors={marketErrors} disabled={loading !== null} />
              <Stack direction="row" spacing={1.5} useFlexGap sx={{ flexWrap: 'wrap' }}>
                <Button onClick={handleRun} busy={loading !== null}>
                  {loading === 'run' ? 'Backtest running…' : 'Run the backtest'}
                </Button>
                <Button variant="ghost" onClick={() => navigate('/backtest/compare', { state: { rule } })} busy={loading !== null}>
                  Compare several assets
                </Button>
                <Button variant="ghost" onClick={() => navigate('/backtest/portfolio', { state: { rule } })} busy={loading !== null}>
                  Combine with other strategies
                </Button>
                <Button variant="ghost" onClick={() => navigate('/backtest/robustness', { state: { rule } })} busy={loading !== null}>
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
