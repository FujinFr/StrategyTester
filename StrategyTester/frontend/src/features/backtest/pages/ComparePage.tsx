import { useState } from 'react';
import { useMutation, useQuery, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query';
import { useLocation } from 'react-router-dom';
import { Stack } from '@mui/material';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { Button, Card, ErrorMessage, Loader, PageHeader } from '@/common/components';
import { compareRule, fetchCoins } from '../api/client';
import CoinPicker from '../components/CoinPicker';
import ComparisonPanel from '../components/ComparisonPanel';
import MarketFields from '../components/MarketFields';
import RulePreview from '../components/RulePreview';
import type { CoinDto, CompareRuleRequest, ComparisonResponse, MarketFieldsValue, Rule } from '../types';
import { BREAKOUT_RULE, coinsError } from '../utils/comparison';
import { describeBacktestError } from '../utils/describe-backtest-error';
import { defaultMarketFields, toRunRequest, type MarketFieldErrors, type RunResult } from '../utils/market';

// "/backtest/compare" — one rule (the one of "/backtest/rule", else the breakout example) on several coins → one row per coin
function ComparePage() {
  const { state }: { state: { rule?: Rule } | null } = useLocation();
  const rule: Rule = state?.rule ?? BREAKOUT_RULE;
  const [coins, setCoins] = useState<string[]>([]);
  const [market, setMarket] = useState<MarketFieldsValue>(defaultMarketFields);
  const [errors, setErrors] = useState<MarketFieldErrors & { coins?: string }>({});
  // only a help to choose: without it the coins are typed by hand
  const available: UseQueryResult<CoinDto[]> = useQuery({ queryKey: ['backtest', 'coins'], queryFn: fetchCoins, staleTime: 300_000, refetchOnWindowFocus: false });
  const comparison: UseMutationResult<ComparisonResponse, Error, CompareRuleRequest> = useMutation({ mutationFn: compareRule });

  const handleCompare = () => {
    const run: RunResult = toRunRequest(market);
    const wrongCoins: string | undefined = coinsError(coins);
    setErrors({ ...(run.ok ? {} : run.errors), coins: wrongCoins });
    if (run.ok && wrongCoins === undefined) comparison.mutate({ ...run.request, coins, ruleJson: JSON.stringify(rule) });
  };

  const error: ErrorDescription | null = comparison.error && describeBacktestError(comparison.error);
  return (
    <div className="st-stack">
      <PageHeader
        title="Comparez une règle sur plusieurs actifs"
        subtitle="Une règle qui ne gagne que sur un seul actif doit peut-être tout au hasard."
      />
      <RulePreview rule={rule} attempts={1} />
      <Card title="Marché">
        <Stack spacing={2}>
          <CoinPicker available={available.data ?? []} value={coins} onChange={setCoins} error={errors.coins} disabled={comparison.isPending} />
          <MarketFields value={market} onChange={setMarket} errors={errors} disabled={comparison.isPending} withCoin={false} />
          <div>
            <Button onClick={handleCompare} busy={comparison.isPending}>
              {comparison.isPending ? 'Comparaison en cours…' : 'Comparer'}
            </Button>
          </div>
        </Stack>
      </Card>
      <Loader active={comparison.isPending} label="Comparaison en cours" />
      <ErrorMessage title={error?.title} message={error?.detail} />
      {comparison.data && <ComparisonPanel comparison={comparison.data} />}
    </div>
  );
}

export default ComparePage;
