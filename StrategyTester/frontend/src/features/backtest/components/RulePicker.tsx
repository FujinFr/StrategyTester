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
        <FormLabel component="legend">To test together</FormLabel>
        <FormGroup>
          {rules.map((rule, index) => (
            <FormControlLabel
              key={index}
              sx={{ py: 0.5 }}
              control={<Checkbox checked={value.includes(index)} onChange={() => toggle(index)} />}
              label={<><strong>{rule.name ?? UNNAMED_RULE}</strong>{' '}{rule.description && <span className="st-label">{rule.description}</span>}</>}
            />
          ))}
        </FormGroup>
        <FormHelperText>{error ?? `From ${MIN_RULES} to ${MAX_RULES} strategies, ${value.length} picked.`}</FormHelperText>
      </FormControl>
      <div>
        <Button variant="ghost" onClick={() => onChange(rules.slice(0, MAX_RULES).map((_, index) => index))} disabled={disabled}>
          Pick the first {MAX_RULES}
        </Button>
        {' '}
        <Button variant="ghost" onClick={() => onChange([])} disabled={disabled || value.length === 0}>Clear all</Button>
      </div>
    </Stack>
  );
}
