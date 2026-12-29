// RulePreview — the rule proposed by the AI, readable first, raw JSON folded below: what the user confirms.
import { Stack } from '@mui/material';
import { Badge, Card } from '@/common/components';
import type { Rule } from '../types';
import { describeRule } from '../utils/describe-rule';
import './RulePreview.css';

type Props = { rule: Rule; attempts: number };

export default function RulePreview({ rule, attempts }: Props) {
  const text = describeRule(rule);
  return (
    <Card title={rule.name ?? 'Proposed rule'}>
      <Stack spacing={1.5}>
        <p className="st-rule-line"><Badge tone="accent">Long</Badge> when <code>{text.long}</code></p>
        {text.short
          ? <p className="st-rule-line"><Badge tone="neutral">Short</Badge> when <code>{text.short}</code></p>
          : <p className="st-rule-line st-rule-line--muted">Never short.</p>}
        {attempts > 1 && <p className="st-rule-line st-rule-line--muted">Corrected by the AI in {attempts} attempts.</p>}
        <details className="st-rule-json">
          <summary>See the JSON of the rule</summary>
          <pre>{JSON.stringify(rule, null, 2)}</pre>
        </details>
      </Stack>
    </Card>
  );
}
