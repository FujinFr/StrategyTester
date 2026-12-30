// RuleJsonField — the rule itself, as JSON: to correct what the AI understood, or to do without it.
import { Stack, TextField } from '@mui/material';
import { Button, ErrorMessage } from '@/common/components';
import { BREAKOUT_RULE } from '../utils/comparison';
import { ruleToText } from '../utils/rule-text';
import './RulePreview.css';

type Props = {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled: boolean;
};

export default function RuleJsonField({ value, onChange, error, disabled }: Props) {
  return (
    <div>
      <details className="st-rule-json">
        <summary>Write or correct the rule yourself (JSON)</summary>
        <Stack spacing={1.5} sx={{ mt: 1.5 }}>
          <TextField
            id="ruleJson"
            label="Rule"
            multiline
            minRows={6}
            maxRows={24}
            fullWidth
            value={value}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            error={error !== undefined}
            helperText="The rule is read again at each change. The engine checks the indicators and their settings when it runs."
            slotProps={{ htmlInput: { spellCheck: false, style: { fontFamily: 'monospace' } }, inputLabel: { shrink: true } }}
          />
          {value.trim() === '' && (
            <div>
              <Button variant="ghost" onClick={() => onChange(ruleToText(BREAKOUT_RULE))} disabled={disabled}>Start from an example</Button>
            </div>
          )}
        </Stack>
      </details>
      {/* outside: a folded panel must not hide why there is nothing to run */}
      <ErrorMessage title={error && 'This rule cannot be used'} message={error} />
    </div>
  );
}
