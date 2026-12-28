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
import type { MarketFieldsValue, MarketRequest, PortfolioResponse, Rule } from '../types';
import { defaultComparisonFields } from '../utils/comparison';
import { describeBacktestError } from '../utils/describe-backtest-error';
import { toMarketRequest, type MarketFieldErrors, type MarketResult } from '../utils/market';
import { availableRules, rulesError } from '../utils/portfolio';

type Run = { market: MarketRequest; rules: Rule[] };

// "/backtest/portfolio" — several rules (the one of "/backtest/rule" and the ready-made ones) on one coin, alone and together
function PortfolioPage() {
  const { state }: { state: { rule?: Rule } | null } = useLocation();
  const [rules] = useState<Rule[]>(() => availableRules(state?.rule));
  const [picked, setPicked] = useState<number[]>(state?.rule ? [0] : []);
  const [market, setMarket] = useState<MarketFieldsValue>(defaultComparisonFields);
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
        overline="Voie B · plusieurs stratégies"
        title="Combinez des stratégies sur un actif"
        subtitle="Des approches qui ne perdent pas au même moment lissent le risque : vérifiez-le sur le passé."
      />
      <Card title="Stratégies">
        <RulePicker rules={rules} value={picked} onChange={handlePick} error={errors.rules} disabled={portfolio.isPending} />
      </Card>
      <Card title="Marché">
        <Stack spacing={2} sx={{ maxWidth: 480 }}>
          <MarketFields value={market} onChange={setMarket} errors={errors} disabled={portfolio.isPending} />
          <div>
            <Button onClick={handleRun} busy={portfolio.isPending}>
              {portfolio.isPending ? 'Test en cours…' : 'Tester ensemble'}
            </Button>
          </div>
        </Stack>
      </Card>
      <Loader active={portfolio.isPending} label="Test en cours" />
      <ErrorMessage title={error?.title} message={error?.detail} />
      {portfolio.data && <PortfolioPanel portfolio={portfolio.data} rules={portfolio.variables.rules} market={portfolio.variables.market} />}
    </div>
  );
}

export default PortfolioPage;
