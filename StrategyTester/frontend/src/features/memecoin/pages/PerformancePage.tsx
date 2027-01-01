// Results of the paper positions (spec §12), as the worker last computed them. No random baseline yet: the API does not serve one.
import { Stack, Typography } from '@mui/material';
import { Card, HttpErrorMessage, Loader, PageHeader, ReadingList } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import { PerformanceSummary } from '../components/PerformanceSummary';
import { usePerformance } from '../hooks/usePaper';
import { isNotComputed } from '../utils/pages';
import { readPerformance, SIMULATION_RULES } from '../utils/read-performance';

export default function PerformancePage() {
  const query = usePerformance();
  const notComputed: boolean = query.isError && isNotComputed(query.error);
  return (
    <Stack spacing={3}>
      <PageHeader title="Paper results"
        subtitle={query.data ? `Computed on ${formatInstant(query.data.computedAt)} (local time), from the simulated positions.` : undefined} />
      <Loader active={query.isPending} label="Loading the results" />
      {notComputed && <Typography>No result yet: the simulator has not run. The figures come with its first positions.</Typography>}
      {query.isError && !notComputed && <HttpErrorMessage error={query.error} />}
      {query.data && (
        <>
          <Card title="What to make of it"><ReadingList readings={readPerformance(query.data)} /></Card>
          <PerformanceSummary performance={query.data} />
        </>
      )}
      <Card title="How the simulator trades"><ReadingList readings={SIMULATION_RULES} /></Card>
    </Stack>
  );
}
