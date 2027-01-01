// What the verdicts are worth: the price of the tokens 1 min to 24 h after their last verdict, as the worker last counted it.
import { Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useState } from 'react';
import { Card, HttpErrorMessage, Loader, PageHeader, ReadingList } from '@/common/components';
import { formatInstant } from '@/common/utils/format';
import { ReturnCountsTable } from '../components/ReturnCountsTable';
import { ReturnsTable } from '../components/ReturnsTable';
import { useReturns } from '../hooks/useMarket';
import { RETURN_HORIZONS_SECS, type ReturnHorizonSecs, type ReturnsDto } from '../types';
import { isNotComputed } from '../utils/pages';
import { COMPARED_AT, HORIZON_LABELS, readVerdicts, RETURN_RULES } from '../utils/returns';

export default function ReturnsPage() {
  const { data, error, isPending } = useReturns();
  const notComputed: boolean = isNotComputed(error);
  return (
    <Stack spacing={3}>
      <PageHeader title="After the verdict" subtitle="Are the verdicts right? The price of the judged tokens is read again 1 minute, 5 minutes, 1 hour and 24 hours later." />
      <Loader active={isPending} label="Loading the prices after the verdicts" />
      {notComputed && <Typography>Nothing counted yet. The figures come a few minutes after the first verdicts.</Typography>}
      {error && !notComputed && <HttpErrorMessage error={error} />}
      {data && <Returns returns={data} />}
      <Card title="How to read these figures"><ReadingList readings={RETURN_RULES} /></Card>
    </Stack>
  );
}

function Returns({ returns: { computedAt, rows, since } }: { returns: ReturnsDto }) {
  const [horizon, setHorizon] = useState<ReturnHorizonSecs>(COMPARED_AT);
  return (
    <>
      <Card title="Typical price change">
        <Stack spacing={2}>
          <ReadingList readings={[readVerdicts(rows)]} />
          <ReturnsTable rows={rows} />
          <Typography variant="body2" color="text.secondary">
            {`Verdicts given since ${formatInstant(since)}, counted on ${formatInstant(computedAt)} (local time).`}
          </Typography>
        </Stack>
      </Card>
      <Card title="Tokens behind the figures">
        <Stack spacing={2}>
          <ToggleButtonGroup exclusive size="small" aria-label="Time after the verdict" value={horizon}
            onChange={(_event, next: ReturnHorizonSecs | null) => { if (next !== null) setHorizon(next); }}>
            {RETURN_HORIZONS_SECS.map((choice) => <ToggleButton key={choice} value={choice}>{HORIZON_LABELS[choice]}</ToggleButton>)}
          </ToggleButtonGroup>
          <ReturnCountsTable rows={rows} horizon={horizon} />
        </Stack>
      </Card>
    </>
  );
}
