import { describe, expect, it } from 'vitest';
import { BREAKOUT_RULE } from './comparison';
import { parseRuleText, ruleToText } from './rule-text';

const errorOf = (value: unknown): string => {
  const result = parseRuleText(typeof value === 'string' ? value : JSON.stringify(value));
  return result.ok ? 'no error' : result.error;
};
const sma = { type: 'sma', period: 10 };

describe('parseRuleText', () => {
  it('reads back the text of a rule', () => {
    expect(parseRuleText(ruleToText(BREAKOUT_RULE))).toEqual({ ok: true, rule: BREAKOUT_RULE });
  });

  it('says why a text is not a rule', () => {
    expect(errorOf('{ "version": 1, ')).toMatch(/not valid JSON/);
    expect(errorOf('[]')).toMatch(/JSON object/);
    expect(errorOf('null')).toMatch(/JSON object/);
    expect(errorOf({ version: 1 })).toMatch(/"long" is missing/);
    expect(errorOf({ version: 1, name: { a: 1 }, long: sma })).toMatch(/"name" must be text/);
  });

  it('gives the path of a node without a type, on both sides', () => {
    expect(errorOf({ version: 1, long: { type: 'gt', left: { period: 10 }, right: sma } })).toMatch(/^long\.left:/);
    expect(errorOf({ version: 1, long: { type: 'and', operands: [sma, {}] } })).toMatch(/^long\.operands\[1\]:/);
    expect(errorOf({ version: 1, long: sma, short: { type: 'not', operand: {} } })).toMatch(/^short\.operand:/);
  });

  it('refuses what the preview could not put in words', () => {
    expect(errorOf({ version: 1, long: { type: 'gt', left: sma } })).toMatch(/cannot be read/);
    expect(errorOf({ version: 1, long: { type: 'and' } })).toMatch(/cannot be read/);
    expect(errorOf({ version: 1, long: { type: 'gt', left: sma, right: 30 } })).toMatch(/cannot be read/);
  });

  it('leaves indicators and bounds to the engine', () => {
    expect(errorOf({ version: 1, long: { type: 'unknown', period: -5 } })).toBe('no error');
  });
});
