// RulePicker — 2 to 10 rules to tick, each with its description. Controlled by the indexes of the ticked rules, MUI.
import { Checkbox, FormControl, FormControlLabel, FormGroup, FormHelperText, FormLabel, Stack } from '@mui/material';
import { Button } from '@/common/components';
import type { Rule } from '../types';
import { MAX_RULES, MIN_RULES, UNNAMED_RULE } from '../utils/portfolio';

type Props = {
  rules: Rule[];
  /** Indexes in `rules`, ascending. */
  value: number[];
  onChange: (picked: number[]) => void;
  error?: string;
  disabled?: boolean;
};

export default function RulePicker({ rules, value, onChange, error, disabled = false }: Props) {
  const toggle = (index: number) =>
    onChange(value.includes(index) ? value.filter((k) => k !== index) : [...value, index].sort((a, b) => a - b));
  return (
    <Stack spacing={1}>
      <FormControl component="fieldset" error={Boolean(error)} disabled={disabled}>
        <FormLabel component="legend">À tester ensemble</FormLabel>
        <FormGroup>
          {rules.map((rule, index) => (
            <FormControlLabel
              key={index}
              control={<Checkbox checked={value.includes(index)} onChange={() => toggle(index)} />}
              label={<><strong>{rule.name ?? UNNAMED_RULE}</strong>{rule.description && <> — {rule.description}</>}</>}
            />
          ))}
        </FormGroup>
        <FormHelperText>{error ?? `De ${MIN_RULES} à ${MAX_RULES} stratégies ; ${value.length} choisies.`}</FormHelperText>
      </FormControl>
      <div>
        <Button variant="ghost" onClick={() => onChange(rules.slice(0, MAX_RULES).map((_, index) => index))} disabled={disabled}>
          Choisir les {MAX_RULES} premières
        </Button>
        {' '}
        <Button variant="ghost" onClick={() => onChange([])} disabled={disabled || value.length === 0}>Tout décocher</Button>
      </div>
    </Stack>
  );
}
