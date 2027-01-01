// StrategyForm — a ready-made strategy (the crossover also asks its two periods), then the shared market fields (MUI).
// Validation lives in utils/backtest-form.ts: an empty or invalid field shows its error, nothing is sent.
import { useState, type FormEvent } from 'react';
import { Stack, TextField } from '@mui/material';
import { Button, Card } from '@/common/components';
import type { MarketFieldsValue } from '../types';
import { toPresetRun, type BacktestFormErrors, type PresetRun, type PresetRunResult } from '../utils/backtest-form';
import { defaultMarketFields } from '../utils/market';
import { PRESETS, type Preset } from '../utils/preset-strategies';
import MarketFields from './MarketFields';
import PresetPicker from './PresetPicker';

type Props = {
  onRun: (run: PresetRun) => void;
  /** A run is in flight: Submit is disabled (no double backtest). */
  loading?: boolean;
};

export default function StrategyForm({ onRun, loading = false }: Props) {
  const [picked, setPicked] = useState<number>(0);
  const [market, setMarket] = useState<MarketFieldsValue>(defaultMarketFields);
  const [fast, setFast] = useState<string>('10');
  const [slow, setSlow] = useState<string>('30');
  const [errors, setErrors] = useState<BacktestFormErrors>({});

  const preset: Preset = PRESETS[picked]!;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const result: PresetRunResult = toPresetRun(preset, { market, fast, slow });
    if (result.ok) {
      setErrors({});
      onRun(result.run);
    } else {
      setErrors(result.errors);
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit}>
      <Stack spacing={3}>
        <Card title="Strategy">
          <Stack spacing={3}>
            <PresetPicker value={picked} onChange={setPicked} disabled={loading} />
            {preset.rule === null && (
              <div className="st-fields">
                <PeriodField id="fast" label="Fast average (candles)" value={fast} onChange={setFast} error={errors.fast} disabled={loading} />
                <PeriodField id="slow" label="Slow average (candles)" value={slow} onChange={setSlow} error={errors.slow} disabled={loading} />
              </div>
            )}
          </Stack>
        </Card>
        <Card title="Market">
          <MarketFields value={market} onChange={setMarket} errors={errors} disabled={loading} />
        </Card>
        <div><Button type="submit" busy={loading}>{loading ? 'Backtest running…' : 'Run the backtest'}</Button></div>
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
