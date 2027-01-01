import { useState } from 'react';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { MenuItem, Stack, TextField } from '@mui/material';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { Button, Card, ErrorMessage, Loader, PageHeader } from '@/common/components';
import { runPortfolio, runRuleBacktest } from '../api/client';
import HalvesPanel from '../components/HalvesPanel';
import MarketFields from '../components/MarketFields';
import RobustnessPanel from '../components/RobustnessPanel';
import type { BacktestResponse, CheckStart, MarketFieldsValue, MarketRequest, PortfolioResponse, Rule } from '../types';
import { describeBacktestError } from '../utils/describe-backtest-error';
import { useSavedStrategies, type SavedStrategies } from '../hooks/useSavedStrategies';
import { describeRule } from '../utils/describe-rule';
import { splitInHalves, type Half, type HalfResult } from '../utils/halves';
import { defaultMarketFields, toMarketRequest, type MarketFieldErrors, type MarketResult } from '../utils/market';
import { availableRules, UNNAMED_RULE } from '../utils/portfolio';
import { periodVariants, type Variant, type VariantResult } from '../utils/robustness';

type Run = { market: MarketRequest; rule: Rule; variants: Variant[] };
type Report = { variants: VariantResult[]; halves: HalfResult[] };

// "/backtest/robustness" — one rule (the one of "/backtest/rule" or a ready-made one), with its periods made shorter and longer, then on each half of the dates
function RobustnessPage() {
  const { state }: { state: CheckStart | null } = useLocation();
  const { saved }: SavedStrategies = useSavedStrategies();
  const [rules] = useState<Rule[]>(() => availableRules(state?.rule, saved.map(({ rule }) => rule)));
  const [picked, setPicked] = useState<number>(0);
  const [market, setMarket] = useState<MarketFieldsValue>(() => state?.market ?? defaultMarketFields());
  const [errors, setErrors] = useState<MarketFieldErrors>({});
  const run: UseMutationResult<Report, Error, Run> = useMutation({ mutationFn: testRobustness });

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
    if (check.ok) run.mutate({ market: check.request, rule, variants });
  };

  const error: ErrorDescription | null = run.error && describeBacktestError(run.error);
  return (
    <div className="st-stack">
      <PageHeader
        title="Test the robustness of a strategy"
        subtitle="Its periods are made up to 30% shorter and longer. Then it runs on each half of the dates. A credible strategy depends neither on one exact number nor on one lucky stretch."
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
      {run.data && <RobustnessPanel results={run.data.variants} market={run.variables.market} />}
      {run.data && run.data.halves.length > 0 && <HalvesPanel results={run.data.halves} />}
    </div>
  );
}

async function testRobustness({ market, rule, variants }: Run): Promise<Report> {
  const [variantResults, halves]: [VariantResult[], HalfResult[]] = await Promise.all([
    testVariants(market, variants),
    Promise.all(splitInHalves(market).map((half) => testHalf(half, rule))),
  ]);
  return { variants: variantResults, halves };
}

/** The portfolio route already tests up to ten rules on the same candles; only its figures rule by rule are read. */
async function testVariants(market: MarketRequest, variants: Variant[]): Promise<VariantResult[]> {
  const { rules }: PortfolioResponse = await runPortfolio({ ...market, rulesJson: variants.map(({ rule }) => JSON.stringify(rule)) });
  return variants.map((variant, index) => ({ ...variant, ...rules[index]! }));
}

/** Never fails: a half too short for the rule must not hide the other figures. */
async function testHalf(half: Half, rule: Rule): Promise<HalfResult> {
  try {
    const { metrics, buyAndHold }: BacktestResponse = await runRuleBacktest({ ...half.market, ruleJson: JSON.stringify(rule) });
    return { ...half, metrics, holdingPct: buyAndHold?.metrics.totalReturnPct ?? null, error: null };
  } catch (error) {
    const { title, detail }: ErrorDescription = describeBacktestError(error);
    return { ...half, metrics: null, holdingPct: null, error: detail === undefined ? title : `${title}: ${detail}` };
  }
}

export default RobustnessPage;
