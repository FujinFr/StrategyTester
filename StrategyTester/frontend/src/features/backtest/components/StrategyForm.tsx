// StrategyForm — the Voie A backtest form (MUI). Validation lives in utils/backtest-form.ts:
// an empty or invalid field shows its error and nothing is sent.
import { useState, type FormEvent } from 'react';
import { Box, Button, Stack, TextField } from '@mui/material';
import type { BacktestRequest } from '../types';
import { toBacktestRequest, type BacktestFormErrors, type BacktestFormValues } from '../utils/backtest-form';

type Props = {
  onRun: (request: BacktestRequest) => void;
};

/** Today in the user's zone, as before ("fr-CA" formats as YYYY-MM-DD). */
const todayLocal = () => new Date().toLocaleDateString('fr-CA', { year: 'numeric', month: '2-digit', day: '2-digit' });

const initialValues = (): BacktestFormValues => ({
  coin: 'BTC', strategyId: '', params: '', initialCapital: '', feeBps: '',
  beginTime: '1970-01-01', endTime: todayLocal(),
});

type Field = { name: keyof BacktestRequest; label: string; type: string; helper?: string };
const FIELDS: Field[] = [
  { name: 'beginTime', label: 'Début', type: 'date' },
  { name: 'endTime', label: 'Fin', type: 'date' },
  { name: 'coin', label: 'Actif (perp Hyperliquid)', type: 'text' },
  { name: 'strategyId', label: 'ID de stratégie', type: 'number' },
  { name: 'initialCapital', label: 'Capital initial', type: 'number' },
  { name: 'feeBps', label: 'Frais (bps)', type: 'number' },
  { name: 'params', label: 'Paramètres', type: 'text', helper: 'ex. 10, 30' },
];

export default function StrategyForm({ onRun }: Props) {
  const [values, setValues] = useState<BacktestFormValues>(initialValues);
  const [errors, setErrors] = useState<BacktestFormErrors>({});

  const handleChange = (name: keyof BacktestRequest, value: string) => {
    setValues((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: undefined }));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const result = toBacktestRequest(values);
    if (result.ok) onRun(result.request);
    else setErrors(result.errors);
  };

  return (
    <Box component="form" noValidate onSubmit={handleSubmit} sx={{ maxWidth: 480 }}>
      <Stack spacing={2}>
        {FIELDS.map(({ name, label, type, helper }) => (
          <TextField
            key={name}
            id={name}
            label={label}
            type={type}
            value={values[name]}
            onChange={(e) => handleChange(name, e.target.value)}
            error={Boolean(errors[name])}
            helperText={errors[name] ?? helper}
            required
            slotProps={{ inputLabel: { shrink: true } }}
          />
        ))}
        <Button type="submit" variant="contained">Lancer le backtest</Button>
      </Stack>
    </Box>
  );
}
