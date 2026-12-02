// The rule proposed by the AI, readable first, raw JSON folded below — what the user confirms.
import type { Rule } from '../types';
import { describeRule } from '../utils/describe-rule';

type Props = { rule: Rule; attempts: number };

export default function RulePreview({ rule, attempts }: Props) {
  const text = describeRule(rule);
  return (
    <div className="card">
      {rule.name && <h3>{rule.name}</h3>}
      <p><strong>LONG</strong> when <code>{text.long}</code></p>
      {text.short
        ? <p><strong>SHORT</strong> when <code>{text.short}</code></p>
        : <p>Never short.</p>}
      {attempts > 1 && <p><small>Corrected by the AI in {attempts} attempts.</small></p>}
      <details>
        <summary>JSON</summary>
        <pre>{JSON.stringify(rule, null, 2)}</pre>
      </details>
    </div>
  );
}
