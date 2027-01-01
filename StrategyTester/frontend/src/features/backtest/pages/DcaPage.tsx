import { useState } from 'react';
import { useMutation, type UseMutationResult } from '@tanstack/react-query';
import { MenuItem, Stack, TextField } from '@mui/material';
import type { ErrorDescription } from '@/common/api/describe-http-error';
import { Button, Card, ErrorMessage, Loader, PageHeader } from '@/common/components';
import { runDca } from '../api/client';
import DcaPanel from '../components/DcaPanel';
import MarketFields from '../components/MarketFields';
import type { DcaRequest, DcaResponse, MarketFieldsValue } from '../types';
import { DCA_RHYTHMS, toDcaRequest, type DcaFormErrors, type DcaFormResult } from '../utils/dca';
import { describeBacktestError } from '../utils/describe-backtest-error';
import { defaultMarketFields } from '../utils/market';

// "/backtest/dca" — the same amount put in at a regular pace, whatever the price (dollar-cost averaging)
function DcaPage() {
  const [market, setMarket] = useState<MarketFieldsValue>(defaultMarketFields);
  const [amount, setAmount] = useState<string>('100');
  const [everyDays, setEveryDays] = useState<number>(7);
  const [errors, setErrors] = useState<DcaFormErrors>({});
  const run: UseMutationResult<DcaResponse, Error, DcaRequest> = useMutation({ mutationFn: runDca });

  const handleRun = () => {
    const check: DcaFormResult = toDcaRequest(market, amount, everyDays);
    setErrors(check.ok ? {} : check.errors);
    if (check.ok) run.mutate(check.request);
  };

  const error: ErrorDescription | null = run.error && describeBacktestError(run.error);
  return (
    <div className="st-stack">
      <PageHeader
        title="Invest regularly"
        subtitle="The same amount at a regular pace, whatever the price. See what it would have given, next to putting everything in on the first day."
      />
      <Card title="Purchases">
        <div className="st-fields">
          <TextField
            id="amount"
            label="Amount per purchase"
            type="number"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            disabled={run.isPending}
            error={Boolean(errors.amount)}
            helperText={errors.amount}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            select
            id="everyDays"
            label="Pace"
            value={everyDays}
            onChange={(e) => setEveryDays(Number(e.target.value))}
            disabled={run.isPending}
            slotProps={{ inputLabel: { shrink: true } }}
          >
            {DCA_RHYTHMS.map(({ days, label }) => <MenuItem key={days} value={days}>{label}</MenuItem>)}
          </TextField>
        </div>
      </Card>
      <Card title="Market">
        <Stack spacing={2}>
          <MarketFields value={market} onChange={setMarket} errors={errors} disabled={run.isPending} without={['initialCapital']} />
          <div><Button onClick={handleRun} busy={run.isPending}>{run.isPending ? 'Computing…' : 'See the result'}</Button></div>
        </Stack>
      </Card>
      <Loader active={run.isPending} label="Computing" />
      <ErrorMessage title={error?.title} message={error?.detail} />
      {run.data && <DcaPanel result={run.data} />}
    </div>
  );
}

export default DcaPage;
