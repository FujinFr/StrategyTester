import { expect, it } from 'vitest';
import type { Rule } from '../types';
import { EXAMPLE_RULES } from './example-rules';

it('the ready-made rules are the examples of the schema, in the same order', () => {
  const examples = import.meta.glob<Rule>('../../../../../schema/examples/*.json', { eager: true, import: 'default' });
  const conditions = ({ long, short }: Rule) => ({ long, short });
  const fromSchema: Rule[] = Object.keys(examples).sort().map((path) => examples[path]!);
  expect(fromSchema).toHaveLength(10);
  expect(EXAMPLE_RULES.map(conditions)).toEqual(fromSchema.map(conditions));
});
