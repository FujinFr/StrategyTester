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
        overline="Voie B · IA locale"
        title="Décrivez votre stratégie"
        subtitle="L'IA la traduit en règle ; vous la relisez avant de lancer le backtest."
      />
      <Card title="Stratégie">
        <Stack spacing={2}>
          <TextField
            id="strategyText"
            label="Votre stratégie, en une phrase"
            multiline
            minRows={4}
            value={text}
            onChange={(e) => { setText(e.target.value); setParsed(null); }}
            disabled={loading !== null}
            placeholder="Long quand la SMA 10 croise au-dessus de la SMA 30 et que le RSI(14) est sous 70"
            slotProps={{ htmlInput: { maxLength: 2000 }, inputLabel: { shrink: true } }}
          />
          <div>
            <Button onClick={handleTranslate} disabled={text.trim() === '' || loading !== null}>
              {loading === 'parse' ? 'Traduction…' : 'Traduire'}
            </Button>
          </div>
        </Stack>
      </Card>

      <Loader active={loading !== null} label={loading === 'parse' ? 'Traduction en cours' : 'Backtest en cours'} />

      {parsed && (
        <>
          <RulePreview rule={parsed.rule} attempts={parsed.attempts} />
          <Card title="Marché">
            <Stack spacing={2} sx={{ maxWidth: 480 }}>
              <MarketFields value={market} onChange={setMarket} errors={marketErrors} disabled={loading !== null} />
              <Stack direction="row" useFlexGap spacing={1.5} sx={{ flexWrap: 'wrap' }}>
                <Button onClick={handleRun} disabled={loading !== null}>
                  {loading === 'run' ? 'Backtest en cours…' : 'Lancer le backtest'}
                </Button>
                <Button variant="ghost" onClick={() => navigate('/backtest/compare', { state: { rule: parsed.rule } })} disabled={loading !== null}>
                  Comparer plusieurs actifs
                </Button>
                <Button variant="ghost" onClick={() => navigate('/backtest/portfolio', { state: { rule: parsed.rule } })} disabled={loading !== null}>
                  Combiner avec d'autres stratégies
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
