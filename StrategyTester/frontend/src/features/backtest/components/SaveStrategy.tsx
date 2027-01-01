// SaveStrategy — gives the rule a name and keeps it in this browser, next to the ready-made ones.
import { useState, type FormEvent } from 'react';
import { TextField } from '@mui/material';
import { Button, Card } from '@/common/components';
import { useSavedStrategies, type SavedStrategies } from '../hooks/useSavedStrategies';
import type { Rule } from '../types';
import { isSameRule } from '../utils/rule-text';
import { MAX_NAME_LENGTH, SAVE_PROBLEMS, type SavedStrategy, type SaveOutcome } from '../utils/saved-strategies';

export default function SaveStrategy({ rule }: { rule: Rule }) {
  const { saved, canSave, save }: SavedStrategies = useSavedStrategies();
  /** Null until the user types: the name of the rule is then proposed, and follows it. */
  const [typed, setTyped] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (!canSave) return null;

  const value: string = typed ?? rule.name ?? '';
  const name: string = value.trim();
  const sameName: SavedStrategy | undefined = saved.find((other) => other.name === name);
  const isKept: boolean = sameName !== undefined && isSameRule(sameName.rule, rule);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const outcome: SaveOutcome = save(name, rule);
    setProblem(outcome === 'saved' ? null : SAVE_PROBLEMS[outcome]);
  };
  const handleName = (next: string) => {
    setTyped(next);
    setProblem(null);
  };

  return (
    <Card title="Keep this strategy">
      <form className="st-stack" noValidate onSubmit={handleSubmit}>
        <TextField id="strategyName" label="Name" value={value} onChange={(e) => handleName(e.target.value)} error={problem !== null}
          helperText={problem ?? helpFor(isKept, sameName !== undefined)}
          slotProps={{ htmlInput: { maxLength: MAX_NAME_LENGTH }, inputLabel: { shrink: true }, formHelperText: { role: 'status' } }} />
        {/* busy, not disabled, once saved: the keyboard focus stays on it */}
        <div><Button type="submit" variant="ghost" disabled={name === ''} busy={isKept}>{sameName && !isKept ? 'Replace the saved one' : 'Save it'}</Button></div>
      </form>
    </Card>
  );
}

function helpFor(isKept: boolean, isNameTaken: boolean): string {
  if (isKept) return 'Saved. It is listed with the ready-made strategies.';
  if (isNameTaken) return 'You already have a strategy with this name, with other conditions.';
  return 'Kept in this browser only, next to the ready-made strategies.';
}
