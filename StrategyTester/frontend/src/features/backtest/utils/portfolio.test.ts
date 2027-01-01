import { expect, it } from 'vitest';
import type { MetricsDto, Rule } from '../types';
import { EXAMPLE_RULES } from './example-rules';
import { availableRules, averageCorrelation, averageDrawdown, rulesError, smoothsRisk } from './portfolio';

it('availableRules puts the rule of the user first', () => {
  const own: Rule = { version: 1, long: { type: 'obv' } };
  expect(availableRules(own)).toEqual([own, ...EXAMPLE_RULES]);
  expect(availableRules(undefined)).toEqual(EXAMPLE_RULES);
  // the AI wrote one of the examples: offered once
  const same: Rule = { version: 1, long: EXAMPLE_RULES[4]!.long };
  expect(availableRules(same)).toEqual([same, ...EXAMPLE_RULES.filter((_, k) => k !== 4)]);
});

it('rulesError accepts 2 to 10 rules', () => {
  expect([1, 2, 10, 11].map((count) => rulesError(count) === undefined)).toEqual([false, true, true, false]);
});

it('averageCorrelation counts each pair once, without the diagonal nor the missing ones', () => {
  expect(averageCorrelation([[1, 0.2, null], [0.2, 1, -0.6], [null, -0.6, 1]])).toBeCloseTo(-0.2, 12);
  expect(averageCorrelation([[1, null], [null, null]])).toBeNaN();
});

it('averageDrawdown leaves out the rules that were not tested', () => {
  const tested = (maxDDPct: number) => ({ metrics: { maxDDPct } as MetricsDto, error: null });
  expect(averageDrawdown([tested(10), { metrics: null, error: 'x' }, tested(30)])).toBe(20);
  expect(averageDrawdown([{ metrics: null, error: 'x' }])).toBeNaN();
});

it('smoothsRisk asks for less risk and no worse return for that risk', () => {
  const figures = (maxDDPct: number, sharpe: number) => ({ totalReturnPct: 5, maxDDPct, sharpe });
  const alone = figures(20, 1);
  expect([figures(12, 1.2), figures(12, 1), figures(12, 0.6), figures(25, 2), figures(20, 2)].map((pair) => smoothsRisk(pair, alone)))
    .toEqual([true, true, false, false, false]);
});

it('availableRules lists the saved strategies before the ready-made ones, each rule once', () => {
  const opened: Rule = { version: 1, long: { type: 'obv' } };
  const other: Rule = { version: 1, name: 'Other', long: { type: 'adx' } };
  expect(availableRules(opened, [{ ...opened, name: 'Kept' }, other])).toEqual([opened, other, ...EXAMPLE_RULES]);
});
