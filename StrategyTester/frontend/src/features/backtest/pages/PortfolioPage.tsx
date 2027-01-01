import { useState } from 'react';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { Stack } from '@mui/material';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { Button, Card, ErrorMessage, Loader, PageHeader } from '@/common/components';
import { runPortfolio } from '../api/client';
import MarketFields from '../components/MarketFields';
import PortfolioPanel from '../components/PortfolioPanel';
import RulePicker from '../components/RulePicker';
import { useSavedStrategies, type SavedStrategies } from '../hooks/useSavedStrategies';
import type { CheckStart, MarketFieldsValue, MarketRequest, PortfolioResponse, Rule } from '../types';
import { describeBacktestError } from '../utils/describe-backtest-error';
import { defaultMarketFields, toMarketRequest, type MarketFieldErrors, type MarketResult } from '../utils/market';
import { availableRules, rulesError } from '../utils/portfolio';

type Run = { market: MarketRequest; rules: Rule[] };

// "/backtest/portfolio" — several rules (the one of "/backtest/rule" and the ready-made ones) on one coin, alone and together
function PortfolioPage() {
  const { state }: { state: CheckStart | null } = useLocation();
  const { saved }: SavedStrategies = useSavedStrategies();
  const [rules] = useState<Rule[]>(() => availableRules(state?.rule, saved.map(({ rule }) => rule)));
  const [picked, setPicked] = useState<number[]>(state?.rule ? [0] : []);
  const [market, setMarket] = useState<MarketFieldsValue>(() => state?.market ?? defaultMarketFields());
  const [errors, setErrors] = useState<MarketFieldErrors & { rules?: string }>({});
  // the rules travel with the run: the ticks may have changed when the answer is shown
  const portfolio: UseMutationResult<PortfolioResponse, Error, Run> = useMutation({
    mutationFn: ({ market: request, rules: run }: Run) => runPortfolio({ ...request, rulesJson: run.map((rule) => JSON.stringify(rule)) }),
  });

  const handlePick = (next: number[]) => {
    setPicked(next);
    setErrors({ ...errors, rules: undefined });
  };

  const handleRun = () => {
    const check: MarketResult = toMarketRequest(market);
    const wrongRules: string | undefined = rulesError(picked.length);
    setErrors({ ...(check.ok ? {} : check.errors), rules: wrongRules });
    if (check.ok && wrongRules === undefined) portfolio.mutate({ market: check.request, rules: picked.map((index) => rules[index]!) });
  };

  const error: ErrorDescription | null = portfolio.error && describeBacktestError(portfolio.error);
  return (
    <div className="st-stack">
      <PageHeader
        title="Combine strategies on one asset"
        subtitle="Strategies that do not lose at the same time smooth the risk. Check it on the past."
      />
      <Card title="Strategies">
        <RulePicker rules={rules} value={picked} onChange={handlePick} error={errors.rules} disabled={portfolio.isPending} />
      </Card>
      <Card title="Market">
        <Stack spacing={2}>
          <MarketFields value={market} onChange={setMarket} errors={errors} disabled={portfolio.isPending} />
          <div>
            <Button onClick={handleRun} busy={portfolio.isPending}>
              {portfolio.isPending ? 'Testing…' : 'Test together'}
            </Button>
          </div>
        </Stack>
      </Card>
      <Loader active={portfolio.isPending} label="Testing" />
      <ErrorMessage title={error?.title} message={error?.detail} />
      {portfolio.data && <PortfolioPanel portfolio={portfolio.data} rules={portfolio.variables.rules} market={portfolio.variables.market} />}
    </div>
  );
}

export default PortfolioPage;
