// MarketFields — the inputs shared by Voie A and Voie B: period, coin, capital, fees. Controlled, MUI.
import { MenuItem, Stack, TextField } from '@mui/material';
import { CANDLE_INTERVALS, type CandleInterval, type MarketFieldsValue } from '../types';
import type { MarketFieldErrors } from '../utils/market';

type Props = {
  value: MarketFieldsValue;
  onChange: (value: MarketFieldsValue) => void;
  errors?: MarketFieldErrors;
  disabled?: boolean;
  /** False when the coins are chosen elsewhere. */
  withCoin?: boolean;
};

const INTERVAL_LABELS: Record<CandleInterval, string> = { '15m': '15 minutes', '1h': '1 heure', '4h': '4 heures', '1d': '1 jour' };

type TextFieldName = Exclude<keyof MarketFieldsValue, 'interval'>;
const FIELDS: { name: TextFieldName; label: string; type: string }[] = [
  { name: 'beginDate', label: 'Début', type: 'date' },
  { name: 'endDate', label: 'Fin', type: 'date' },
  { name: 'coin', label: 'Actif (perp Hyperliquid)', type: 'text' },
  { name: 'initialCapital', label: 'Capital initial', type: 'number' },
  { name: 'feeBps', label: 'Frais (bps)', type: 'number' },
];

export default function MarketFields({ value, onChange, errors = {}, disabled = false, withCoin = true }: Props) {
  return (
    <Stack spacing={2}>
      <TextField
        select
        id="interval"
        label="Bougies"
        value={value.interval}
        onChange={(e) => onChange({ ...value, interval: e.target.value as CandleInterval })}
        disabled={disabled}
        helperText="Le Sharpe s'annualise selon l'intervalle."
        slotProps={{ inputLabel: { shrink: true } }}
      >
        {CANDLE_INTERVALS.map((i) => <MenuItem key={i} value={i}>{INTERVAL_LABELS[i]}</MenuItem>)}
      </TextField>
      {FIELDS.filter(({ name }) => withCoin || name !== 'coin').map(({ name, label, type }) => (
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
