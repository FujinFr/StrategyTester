import { expect, it } from 'vitest';
import { PRESETS, crossoverRule } from './preset-strategies';

it('offers the adjustable crossover first, then ready-made rules that all say what they do', () => {
  expect(PRESETS[0]!.rule).toBeNull();
  expect(PRESETS.slice(1).every(({ name, description, rule }) => name !== '' && description !== '' && rule !== null)).toBe(true);
  expect(new Set(PRESETS.map(({ name }) => name)).size).toBe(PRESETS.length);
  expect(PRESETS.map(({ name }) => name)).not.toContain('Moving average crossover');
});

it('writes the crossover as a rule: long above, short below', () => {
  const sides = { left: { type: 'sma', period: 10 }, right: { type: 'sma', period: 30 } };
  expect(crossoverRule(10, 30)).toMatchObject({ version: 1, long: { type: 'gt', ...sides }, short: { type: 'lt', ...sides } });
});
