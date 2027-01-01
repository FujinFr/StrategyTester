// MarketFields — the inputs shared by Voie A and Voie B: period, coin, capital, fees, slippage. Controlled, MUI.
import { MenuItem, TextField } from '@mui/material';
import { CANDLE_INTERVALS, type CandleInterval, type MarketFieldsValue } from '../types';
import { withInterval, type MarketFieldErrors } from '../utils/market';

type Props = {
  value: MarketFieldsValue;
  onChange: (value: MarketFieldsValue) => void;
  errors?: MarketFieldErrors;
  disabled?: boolean;
  /** Fields asked elsewhere, or that make no sense for the page. */
  without?: readonly TextFieldName[];
};

const INTERVAL_LABELS: Record<CandleInterval, string> = { '15m': '15 minutes', '1h': '1 hour', '4h': '4 hours', '1d': '1 day' };

type TextFieldName = Exclude<keyof MarketFieldsValue, 'interval'>;
const FIELDS: { name: TextFieldName; label: string; type: string; hint?: string }[] = [
  { name: 'beginDate', label: 'Start', type: 'date' },
  { name: 'endDate', label: 'End', type: 'date' },
  { name: 'coin', label: 'Asset (Hyperliquid perp)', type: 'text' },
  { name: 'initialCapital', label: 'Initial capital', type: 'number' },
  { name: 'feeBps', label: 'Fees (bps)', type: 'number' },
  { name: 'slippageBps', label: 'Slippage (bps)', type: 'number', hint: 'Gap with the price really paid. Higher for assets that trade little.' },
];

export default function MarketFields({ value, onChange, errors = {}, disabled = false, without = [] }: Props) {
  return (
    <div className="st-fields">
      <TextField
        select
        id="interval"
        label="Candles"
        value={value.interval}
        onChange={(e) => onChange(withInterval(value, e.target.value as CandleInterval))}
        disabled={disabled}
        helperText="The Sharpe ratio is annualised for this interval."
        slotProps={{ inputLabel: { shrink: true } }}
      >
        {CANDLE_INTERVALS.map((i) => <MenuItem key={i} value={i}>{INTERVAL_LABELS[i]}</MenuItem>)}
      </TextField>
      {FIELDS.filter(({ name }) => !without.includes(name)).map(({ name, label, type, hint }) => (
        <TextField
          key={name}
          id={name}
          label={label}
          type={type}
          value={value[name]}
          onChange={(e) => onChange({ ...value, [name]: e.target.value })}
          error={Boolean(errors[name])}
          helperText={errors[name] ?? hint}
          disabled={disabled}
          required
          slotProps={{ inputLabel: { shrink: true } }}
        />
      ))}
    </div>
  );
}
