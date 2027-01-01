import { useState } from 'react';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { MenuItem, Stack, TextField } from '@mui/material';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { Button, Card, ErrorMessage, Loader, PageHeader } from '@/common/components';
import { runPortfolio } from '../api/client';
import MarketFields from '../components/MarketFields';
import RobustnessPanel from '../components/RobustnessPanel';
import type { MarketFieldsValue, MarketRequest, PortfolioResponse, Rule } from '../types';
import { describeBacktestError } from '../utils/describe-backtest-error';
import { describeRule } from '../utils/describe-rule';
import { defaultMarketFields, toMarketRequest, type MarketFieldErrors, type MarketResult } from '../utils/market';
import { availableRules, UNNAMED_RULE } from '../utils/portfolio';
import { periodVariants, type Variant, type VariantResult } from '../utils/robustness';

type Run = { market: MarketRequest; variants: Variant[] };

// "/backtest/robustness" — one rule (the one of "/backtest/rule" or a ready-made one), with its periods made shorter and longer
function RobustnessPage() {
  const { state }: { state: { rule?: Rule } | null } = useLocation();
  const [rules] = useState<Rule[]>(() => availableRules(state?.rule));
  const [picked, setPicked] = useState<number>(0);
  const [market, setMarket] = useState<MarketFieldsValue>(defaultMarketFields);
  const [errors, setErrors] = useState<MarketFieldErrors>({});
  const run: UseMutationResult<VariantResult[], Error, Run> = useMutation({ mutationFn: testVariants });

  const rule: Rule = rules[picked]!;
  const { long, short }: ReturnType<typeof describeRule> = describeRule(rule);
  const variants: Variant[] = periodVariants(rule);
  const nothingToChange: boolean = variants.length < 2;

  // the figures shown belong to the previous strategy
  const handlePick = (index: number) => {
    setPicked(index);
    run.reset();
  };

  const handleRun = () => {
    const check: MarketResult = toMarketRequest(market);
    setErrors(check.ok ? {} : check.errors);
    if (check.ok) run.mutate({ market: check.request, variants });
  };

  const error: ErrorDescription | null = run.error && describeBacktestError(run.error);
  return (
    <div className="st-stack">
      <PageHeader
        title="Test the robustness of a strategy"
        subtitle="Its periods are made up to 30% shorter and longer. A credible strategy does not depend on one exact number."
      />
      <Card title="Strategy">
        <Stack spacing={2}>
          <TextField
            select
            id="rule"
            label="Strategy"
            value={picked}
            onChange={(e) => handlePick(Number(e.target.value))}
            disabled={run.isPending}
            error={nothingToChange}
            helperText={nothingToChange ? 'This strategy has no period to change.' : undefined}
            slotProps={{ inputLabel: { shrink: true } }}
          >
            {rules.map(({ name }, index) => <MenuItem key={index} value={index}>{name ?? UNNAMED_RULE}</MenuItem>)}
          </TextField>
          <p className="st-label">Long when {long}{short !== undefined && `. Short when ${short}`}</p>
        </Stack>
      </Card>
      <Card title="Market">
        <Stack spacing={2}>
          <MarketFields value={market} onChange={setMarket} errors={errors} disabled={run.isPending} />
          <div>
            <Button onClick={handleRun} disabled={nothingToChange} busy={run.isPending}>
              {run.isPending ? 'Testing…' : 'Test the robustness'}
            </Button>
          </div>
        </Stack>
      </Card>
      <Loader active={run.isPending} label="Testing" />
      <ErrorMessage title={error?.title} message={error?.detail} />
      {run.data && <RobustnessPanel results={run.data} market={run.variables.market} />}
    </div>
  );
}

/** The portfolio route already tests up to ten rules on the same candles; only its figures rule by rule are read. */
async function testVariants({ market, variants }: Run): Promise<VariantResult[]> {
  const { rules }: PortfolioResponse = await runPortfolio({ ...market, rulesJson: variants.map(({ rule }) => JSON.stringify(rule)) });
  return variants.map((variant, index) => ({ ...variant, ...rules[index]! }));
}

export default RobustnessPage;
