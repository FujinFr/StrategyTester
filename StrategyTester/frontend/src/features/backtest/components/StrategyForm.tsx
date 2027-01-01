// StrategyForm — a ready-made strategy (the crossover also asks its two periods) or one of the user's own, then the shared market fields (MUI).
// Validation lives in utils/backtest-form.ts: an empty or invalid field shows its error, nothing is sent.
import { useState, type FormEvent } from 'react';
import { useNavigate, type NavigateFunction } from 'react-router-dom';
import { Stack, TextField } from '@mui/material';
import { Button, Card } from '@/common/components';
import { useSavedStrategies, type SavedStrategies } from '../hooks/useSavedStrategies';
import type { CheckStart, MarketFieldsValue } from '../types';
import { toPresetRun, type BacktestFormErrors, type PresetRun, type PresetRunResult } from '../utils/backtest-form';
import { defaultMarketFields } from '../utils/market';
import { PRESETS, toPreset, type Preset } from '../utils/preset-strategies';
import { SAVE_PROBLEMS, type SavedStrategy, type SaveOutcome } from '../utils/saved-strategies';
import MarketFields from './MarketFields';
import PresetPicker from './PresetPicker';

type Props = {
  onRun: (run: PresetRun) => void;
  /** A run is in flight: Submit is disabled (no double backtest). */
  loading?: boolean;
};

export default function StrategyForm({ onRun, loading = false }: Props) {
  const navigate: NavigateFunction = useNavigate();
  const [picked, setPicked] = useState<number>(0);
  const [market, setMarket] = useState<MarketFieldsValue>(defaultMarketFields);
  const [fast, setFast] = useState<string>('10');
  const [slow, setSlow] = useState<string>('30');
  const [errors, setErrors] = useState<BacktestFormErrors>({});

  const { saved, save, remove }: SavedStrategies = useSavedStrategies();
  const [deleted, setDeleted] = useState<SavedStrategy | null>(null);
  const [undoProblem, setUndoProblem] = useState<string | null>(null);

  // another tab may have shortened the list: back to the first one, visibly
  const shown: number = picked < PRESETS.length + saved.length ? picked : 0;
  const own: SavedStrategy | undefined = saved[shown - PRESETS.length];
  const preset: Preset = own ? toPreset(own) : PRESETS[shown] ?? PRESETS[0]!;

  const handleDelete = (strategy: SavedStrategy) => {
    if (!remove(strategy.name)) return;
    setDeleted(strategy);
    setUndoProblem(null);
    setPicked(0);
  };
  const handleUndo = ({ name, rule }: SavedStrategy) => {
    const outcome: SaveOutcome = save(name, rule);
    if (outcome === 'saved') setDeleted(null);
    else setUndoProblem(SAVE_PROBLEMS[outcome]);
  };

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
            <PresetPicker legend="Ready-made" presets={PRESETS} value={shown} onChange={setPicked} disabled={loading} />
            {saved.length > 0 && (
              <PresetPicker legend="Yours, kept in this browser" presets={saved.map(toPreset)} value={shown - PRESETS.length}
                onChange={(index) => setPicked(PRESETS.length + index)} disabled={loading} />
            )}
            {own && (
              <div className="st-actions">
                <Button variant="ghost" busy={loading} onClick={() => navigate('/backtest/rule', { state: { rule: own.rule, market } satisfies CheckStart })}>Change its rule</Button>
                <Button variant="ghost" busy={loading} onClick={() => handleDelete(own)}>Delete it</Button>
              </div>
            )}
            {deleted && (
              <div className="st-actions" role="status">
                <span>{undoProblem ?? `${deleted.name} is deleted.`}</span>
                <Button variant="ghost" onClick={() => handleUndo(deleted)}>Undo</Button>
              </div>
            )}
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
