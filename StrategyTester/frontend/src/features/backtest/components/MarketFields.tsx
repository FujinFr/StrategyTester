// MarketFields — the inputs shared by Voie A and Voie B: period, coin, capital, fees. Controlled, MUI.
import { Stack, TextField } from '@mui/material';
import type { MarketFieldsValue } from '../types';
import type { MarketFieldErrors } from '../utils/market';

type Props = {
  value: MarketFieldsValue;
  onChange: (value: MarketFieldsValue) => void;
  errors?: MarketFieldErrors;
  disabled?: boolean;
};

const FIELDS: { name: keyof MarketFieldsValue; label: string; type: string }[] = [
  { name: 'beginDate', label: 'Début', type: 'date' },
  { name: 'endDate', label: 'Fin', type: 'date' },
  { name: 'coin', label: 'Actif (perp Hyperliquid)', type: 'text' },
  { name: 'initialCapital', label: 'Capital initial', type: 'number' },
  { name: 'feeBps', label: 'Frais (bps)', type: 'number' },
];

export default function MarketFields({ value, onChange, errors = {}, disabled = false }: Props) {
  return (
    <Stack spacing={2}>
      {FIELDS.map(({ name, label, type }) => (
        <TextField
          key={name}
          id={name}
          label={label}
          type={type}
          value={value[name]}
          onChange={(e) => onChange({ ...value, [name]: e.target.value })}
          error={Boolean(errors[name])}
          helperText={errors[name]}
          disabled={disabled}
          required
          slotProps={{ inputLabel: { shrink: true } }}
        />
      ))}
    </Stack>
  );
}
