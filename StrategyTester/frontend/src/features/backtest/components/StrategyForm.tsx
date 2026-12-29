// StrategyForm — Voie A: the predefined strategy and its two periods, then the shared market fields (MUI).
// Validation lives in utils/backtest-form.ts: an empty or invalid field shows its error, nothing is sent.
import { useState, type FormEvent } from 'react';
import { Stack, TextField } from '@mui/material';
import { Button, Card } from '@/common/components';
import type { BacktestRequest, MarketFieldsValue } from '../types';
import { toBacktestRequest, type BacktestFormErrors, type BacktestFormResult } from '../utils/backtest-form';
import { defaultMarketFields } from '../utils/market';
import MarketFields from './MarketFields';

type Props = {
  onRun: (request: BacktestRequest) => void;
  /** A run is in flight: Submit is disabled (no double backtest). */
  loading?: boolean;
};

export default function StrategyForm({ onRun, loading = false }: Props) {
  const [market, setMarket] = useState<MarketFieldsValue>(defaultMarketFields);
  const [fast, setFast] = useState<string>('10');
  const [slow, setSlow] = useState<string>('30');
  const [errors, setErrors] = useState<BacktestFormErrors>({});

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const result: BacktestFormResult = toBacktestRequest({ market, fast, slow });
    if (result.ok) {
      setErrors({});
      onRun(result.request);
    } else {
      setErrors(result.errors);
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit}>
      <Stack spacing={3}>
        <Card title="Croisement de deux moyennes mobiles">
          <Stack spacing={2}>
            <div>
              Long quand la moyenne rapide passe au-dessus de la lente, short quand elle repasse en dessous.
            </div>
            <div className="st-fields">
              <PeriodField id="fast" label="Moyenne rapide (bougies)" value={fast} onChange={setFast} error={errors.fast} disabled={loading} />
              <PeriodField id="slow" label="Moyenne lente (bougies)" value={slow} onChange={setSlow} error={errors.slow} disabled={loading} />
            </div>
          </Stack>
        </Card>
        <Card title="Marché">
          <MarketFields value={market} onChange={setMarket} errors={errors} disabled={loading} />
        </Card>
        <div><Button type="submit" busy={loading}>{loading ? 'Backtest en cours…' : 'Lancer le backtest'}</Button></div>
      </Stack>
    </form>
  );
}

type PeriodFieldProps = { id: string; label: string; value: string; onChange: (value: string) => void; error?: string; disabled: boolean };

function PeriodField({ id, label, value, onChange, error, disabled }: PeriodFieldProps) {
  return (
    <TextField id={id} label={label} type="number" required value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}
      error={Boolean(error)} helperText={error} slotProps={{ inputLabel: { shrink: true } }} />
  );
}
