// StrategyForm — Voie A: the shared market fields + the predefined strategy and its params (MUI).
// Validation lives in utils/backtest-form.ts: an empty or invalid field shows its error, nothing is sent.
import { useState, type FormEvent } from 'react';
import { Stack, TextField } from '@mui/material';
import { Button } from '@/common/components';
import type { BacktestRequest, MarketFieldsValue } from '../types';
import { toBacktestRequest, type BacktestFormErrors } from '../utils/backtest-form';
import { defaultMarketFields } from '../utils/market';
import MarketFields from './MarketFields';

type Props = {
  onRun: (request: BacktestRequest) => void;
  /** A run is in flight: Submit is disabled (no double backtest). */
  loading?: boolean;
};

export default function StrategyForm({ onRun, loading = false }: Props) {
  const [market, setMarket] = useState<MarketFieldsValue>(defaultMarketFields);
  const [strategyId, setStrategyId] = useState<string>('');
  const [params, setParams] = useState<string>('');
  const [errors, setErrors] = useState<BacktestFormErrors>({});

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const result = toBacktestRequest({ market, strategyId, params });
    if (result.ok) {
      setErrors({});
      onRun(result.request);
    } else {
      setErrors(result.errors);
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit}>
      <Stack spacing={2} sx={{ maxWidth: 480 }}>
        <MarketFields value={market} onChange={setMarket} errors={errors} disabled={loading} />
        <TextField id="strategyId" label="ID de stratégie" type="number" required value={strategyId}
          onChange={(e) => setStrategyId(e.target.value)} disabled={loading}
          error={Boolean(errors.strategyId)} helperText={errors.strategyId}
          slotProps={{ inputLabel: { shrink: true } }} />
        <TextField id="params" label="Paramètres" required value={params}
          onChange={(e) => setParams(e.target.value)} disabled={loading}
          error={Boolean(errors.params)} helperText={errors.params ?? 'ex. 10, 30'}
          slotProps={{ inputLabel: { shrink: true } }} />
        <Button type="submit" disabled={loading}>Lancer le backtest</Button>
      </Stack>
    </form>
  );
}
