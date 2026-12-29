// Results of the paper positions (spec §12), as the worker last computed them. No random baseline yet: the API does not serve one.
import { Stack, Typography } from '@mui/material';
import { HttpErrorMessage, Loader, PageHeader } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import { PerformanceSummary } from '../components/PerformanceSummary';
import { usePerformance } from '../hooks/usePaper';
import { isNotFound } from '../utils/pages';

export default function PerformancePage() {
  const query = usePerformance();
  const notComputed: boolean = query.isError && isNotFound(query.error);
  return (
    <Stack spacing={3}>
      <PageHeader title="Paper results"
        subtitle={query.data ? `Computed on ${formatInstant(query.data.computedAt)} (local time), from the simulated positions.` : undefined} />
      <Loader active={query.isPending} label="Loading the results" />
      {notComputed && <Typography>No result yet: the simulation has not run.</Typography>}
      {query.isError && !notComputed && <HttpErrorMessage error={query.error} />}
      {query.data && <PerformanceSummary performance={query.data} />}
    </Stack>
  );
}
