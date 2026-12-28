// CoinPicker — 2 to 10 coins, from the list ranked by volume or typed by hand (the list may be unavailable). Controlled, MUI.
import { Autocomplete, Stack, TextField } from '@mui/material';
import { Button } from '@/common/components';
import type { CoinDto } from '../types';
import { MAX_COINS, MIN_COINS, mostTraded, toCoinList } from '../utils/comparison';

type Props = {
  /** Most traded first; empty while it loads or when it cannot be read. */
  available: CoinDto[];
  value: string[];
  onChange: (coins: string[]) => void;
  error?: string;
  disabled?: boolean;
};

const VOLUME = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });

export default function CoinPicker({ available, value, onChange, error, disabled = false }: Props) {
  const volumes = new Map<string, number>(available.map(({ coin, dayVolumeUsd }) => [coin, dayVolumeUsd]));
  return (
    <Stack spacing={1}>
      <Autocomplete
        multiple
        freeSolo
        autoSelect
        filterSelectedOptions
        id="coins"
        options={available.map(({ coin }) => coin)}
        value={value}
        onChange={(_, coins) => onChange(toCoinList(coins))}
        disabled={disabled}
        renderOption={({ key, ...props }, coin) => (
          <li key={key} {...props}>{coin}&nbsp;<span className="st-overline">{VOLUME.format(volumes.get(coin) ?? 0)} $ / 24 h</span></li>
        )}
        renderInput={(params) => (
          <TextField
            {...params}
            label="Actifs (perps Hyperliquid)"
            error={Boolean(error)}
            helperText={error ?? `De ${MIN_COINS} à ${MAX_COINS}, triés par volume sur 24 h.`}
          />
        )}
      />
      <div>
        <Button variant="ghost" onClick={() => onChange(mostTraded(available))} disabled={disabled || available.length === 0}>
          Les {MAX_COINS} plus échangés
        </Button>
      </div>
    </Stack>
  );
}
