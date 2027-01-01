import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { NavigateFunction } from 'react-router-dom';
import { Stack, TextField } from '@mui/material';
import { Button, Card, ErrorMessage, Loader, PageHeader } from '@/common/components';
import { useIsMounted } from '@/common/hooks/useIsMounted';
import { parseStrategy, runRuleBacktest } from '../api/client';
import MarketFields from '../components/MarketFields';
import NextChecks from '../components/NextChecks';
import RuleJsonField from '../components/RuleJsonField';
import RulePreview from '../components/RulePreview';
import SaveStrategy from '../components/SaveStrategy';
import type { BacktestReport, BacktestResponse, CheckStart, MarketFieldsValue, ParsedRule, Rule } from '../types';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { describeBacktestError } from '../utils/describe-backtest-error';
import { defaultMarketFields, toMarketRequest, type MarketFieldErrors } from '../utils/market';
import { useHistory, type History } from '../hooks/useHistory';
import { UNNAMED_RULE } from '../utils/portfolio';
import { parseRuleText, ruleToText, type RuleTextResult } from '../utils/rule-text';

// "/backtest/rule" — Voie B: text → rule (local AI) → the user checks it, corrects it or writes it → backtest → /results
function RuleBacktestPage() {
  // opened with a saved strategy to change it, or with nothing
  const { state }: { state: CheckStart | null } = useLocation();
  const [text, setText] = useState<string>('');
  // the rule as JSON text, written by the AI or by the user: the only source of what is shown and run
  const [json, setJson] = useState<string>(() => (state?.rule ? ruleToText(state.rule) : ''));
  /** Null once the user wrote or changed the rule: it is theirs, no longer the translation of the sentence. */
  const [attempts, setAttempts] = useState<number | null>(null);
  const [market, setMarket] = useState<MarketFieldsValue>(() => state?.market ?? defaultMarketFields());
  const [loading, setLoading] = useState<'parse' | 'run' | null>(null);
  const [error, setError] = useState<ErrorDescription | null>(null);
  const [marketErrors, setMarketErrors] = useState<MarketFieldErrors>({});
  const navigate: NavigateFunction = useNavigate();
  const isMounted: () => boolean = useIsMounted();
  const { remember }: History = useHistory();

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
      const report: BacktestReport = { ...result, tested: { name: rule.name ?? UNNAMED_RULE, rule, market: marketCheck.request } };
      remember(report);
      if (isMounted()) navigate('/results', { state: report });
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
              <div>
                <Button onClick={handleRun} busy={loading !== null}>
                  {loading === 'run' ? 'Backtest running…' : 'Run the backtest'}
                </Button>
              </div>
            </Stack>
          </Card>
          <SaveStrategy rule={rule} />
          <Card title="Or start with a check"><NextChecks rule={rule} market={market} busy={loading !== null} /></Card>
        </>
      )}

      <ErrorMessage title={error?.title} message={error?.detail} />
    </div>
  );
}

export default RuleBacktestPage;
