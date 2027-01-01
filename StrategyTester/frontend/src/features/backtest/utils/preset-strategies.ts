// What "/backtest" offers: the crossover of two averages whose periods are chosen, then the ready-made rules. Pure.
import type { Rule } from '../types';
import { describeRule } from './describe-rule';
import { EXAMPLE_RULES } from './example-rules';
import type { SavedStrategy } from './saved-strategies';

export interface Preset {
  name: string;
  description: string;
  /** null: the crossover, whose rule depends on the two periods. */
  rule: Rule | null;
}

const CROSSOVER: Preset = {
  name: 'Crossover of two averages',
  description: 'Long while the fast average is above the slow one, short while it is below. You choose both periods.',
  rule: null,
};

/** The first example is a crossover with fixed periods: the one above already covers it. */
export const PRESETS: readonly Preset[] = [
  CROSSOVER,
  // each example has a name and a description: preset-strategies.test.ts checks it
  ...EXAMPLE_RULES.slice(1).map((rule): Preset => ({ name: rule.name ?? '', description: rule.description ?? '', rule })),
];

/** A strategy of the user, offered like the ready-made ones: its conditions say what it does. */
export function toPreset({ name, rule }: SavedStrategy): Preset {
  const { long, short } = describeRule(rule);
  return { name, description: short ? `Long when ${long}. Short when ${short}.` : `Long when ${long}.`, rule };
}

/** The rule that gives the same signals as the predefined strategy of the engine (S3, equivalence test). */
export function crossoverRule(fast: number, slow: number): Rule {
  const sides = { left: { type: 'sma', period: fast }, right: { type: 'sma', period: slow } };
  return { version: 1, name: `Crossover of the ${fast} and ${slow} candle averages`, long: { type: 'gt', ...sides }, short: { type: 'lt', ...sides } };
}
