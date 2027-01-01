// Results of the paper strategies (spec §12), as the worker last computed them: compared first, then each one in full.
import { Stack, Typography } from '@mui/material';
import type { UseQueryResult } from '@tanstack/react-query';
import { Card, HttpErrorMessage, Loader, PageHeader, ReadingList } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import { PerformanceSummary } from '../components/PerformanceSummary';
import { StrategyComparison, type StrategyResult } from '../components/StrategyComparison';
import { usePerformance } from '../hooks/usePaper';
import type { PaperStrategy, PerformanceDto } from '../types';
import { isNotComputed } from '../utils/pages';
import { PAPER_STRATEGY_LABELS } from '../utils/paper';
import { readComparison, readPerformance, SIMULATION_RULES } from '../utils/read-performance';

export default function PerformancePage() {
  const baseline = usePerformance('baseline');
  const filtered = usePerformance('filtered');
  const results: StrategyResult[] = [];
  if (baseline.data) results.push({ strategy: 'baseline', performance: baseline.data });
  if (filtered.data) results.push({ strategy: 'filtered', performance: filtered.data });
  return (
    <Stack spacing={3}>
      <PageHeader title="Paper results" subtitle="Two simulated strategies on the same market: one buys everything, the other only what the filters approve." />
      {baseline.data && filtered.data && (
        <Card title="Do the filters help?">
          <Stack spacing={2}>
            <ReadingList readings={[readComparison(baseline.data, filtered.data)]} />
            <StrategyComparison results={results} />
          </Stack>
        </Card>
      )}
      <StrategyResults strategy="baseline" query={baseline} />
      <StrategyResults strategy="filtered" query={filtered} />
      <Card title="How the simulator trades"><ReadingList readings={SIMULATION_RULES} /></Card>
    </Stack>
  );
}

/** One strategy in full. Its failure, or its absence, hides nothing of the other. */
function StrategyResults({ strategy, query }: { strategy: PaperStrategy; query: UseQueryResult<PerformanceDto> }) {
  const label: string = PAPER_STRATEGY_LABELS[strategy];
  const notComputed: boolean = query.isError && isNotComputed(query.error);
  return (
    <Card title={label}>
      <Stack spacing={2}>
        <Loader active={query.isPending} label={`Loading the results: ${label}`} />
        {notComputed && <Typography>No result yet: the simulator has not run. The figures come with its first positions.</Typography>}
        {query.isError && !notComputed && <HttpErrorMessage error={query.error} />}
        {query.data && (
          <>
            <Typography variant="body2" color="text.secondary">{`Computed on ${formatInstant(query.data.computedAt)} (local time).`}</Typography>
            <ReadingList readings={readPerformance(query.data)} />
            <PerformanceSummary performance={query.data} />
          </>
        )}
      </Stack>
    </Card>
  );
}
