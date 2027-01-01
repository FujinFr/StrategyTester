// RulePreview — the rule in words, raw JSON folded below: what the user confirms.
import { Stack } from '@mui/material';
import { Badge, Card } from '@/common/components';
import type { Rule } from '../types';
import { describeRule } from '../utils/describe-rule';
import { ruleToText } from '../utils/rule-text';
import './RulePreview.css';

type Props = {
  rule: Rule;
  attempts: number;
  /** Off when the page already shows the JSON. */
  withJson?: boolean;
};

export default function RulePreview({ rule, attempts, withJson = true }: Props) {
  const text = describeRule(rule);
  return (
    <Card title={rule.name ?? 'Proposed rule'}>
      <Stack spacing={1.5}>
        <p className="st-rule-line"><Badge tone="accent">Long</Badge> when <code>{text.long}</code></p>
        {text.short
          ? <p className="st-rule-line"><Badge tone="neutral">Short</Badge> when <code>{text.short}</code></p>
          : <p className="st-rule-line st-rule-line--muted">Never short.</p>}
        {attempts > 1 && <p className="st-rule-line st-rule-line--muted">Corrected by the AI in {attempts} attempts.</p>}
        {withJson && (
          <details className="st-rule-json">
            <summary>See the JSON of the rule</summary>
            <pre>{ruleToText(rule)}</pre>
          </details>
        )}
      </Stack>
    </Card>
  );
}
