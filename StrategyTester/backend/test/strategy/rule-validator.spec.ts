import fs from 'node:fs';
import path from 'node:path';
import { compileRuleValidator } from '../../src/strategy/utils/rule-validator';
import { RULE_SCHEMA_PATH } from '../utils/test-env';

const schema: object = JSON.parse(fs.readFileSync(RULE_SCHEMA_PATH, 'utf8'));
const validate = compileRuleValidator(schema);
const examplesDir = path.join(path.dirname(RULE_SCHEMA_PATH), 'examples');

const sma = (period: number) => ({ type: 'sma', period });
const base = { version: 1, long: { type: 'gt', left: sma(10), right: sma(30) } };

describe('compileRuleValidator (schema/strategy-rule.schema.json)', () => {
  it.each(fs.readdirSync(examplesDir).filter((f) => f.endsWith('.json')))('accepts example %s', (file) => {
    const rule: unknown = JSON.parse(fs.readFileSync(path.join(examplesDir, file), 'utf8'));
    expect(validate(rule)).toEqual({ valid: true });
  });

  it('rejects an unknown node type', () => {
    const res = validate({ ...base, long: { type: 'moon_phase' } });
    expect(res.valid).toBe(false);
    expect(!res.valid && res.errors).toMatch(/\/long/);
  });

  it('rejects period 0 and names the JSON path', () => {
    const res = validate({ ...base, long: { ...base.long, left: sma(0) } });
    expect(res).toMatchObject({ valid: false });
    expect(!res.valid && res.errors).toMatch(/\/long\/left\/period/);
  });

  it('rejects an "and" with a single operand', () => {
    const res = validate({ ...base, long: { type: 'and', operands: [base.long] } });
    expect(res.valid).toBe(false);
  });

  it('rejects a hallucinated extra property', () => {
    const res = validate({ ...base, long: { ...base.long, weight: 2 } });
    expect(res.valid).toBe(false);
  });

  it('rejects a rule without "long"', () => {
    expect(validate({ version: 1 }).valid).toBe(false);
  });

  it('rejects a pathologically nested rule instead of crashing', () => {
    let node: object = base.long;
    for (let k = 0; k < 20_000; k++) node = { type: 'not', operand: node };
    expect(validate({ version: 1, long: node }).valid).toBe(false);
  });

  describe('stochrsi / stoch split (single-series vs H/L/C)', () => {
    const withLeft = (left: object) => ({ ...base, long: { ...base.long, left } });

    it('accepts the stochrsi format (source, period, fastk_period, fastd_period, output)', () => {
      const node = { type: 'stochrsi', source: { type: 'field', name: 'close' }, period: 14, fastk_period: 5, fastd_period: 3, output: 'k' };
      expect(validate(withLeft(node))).toEqual({ valid: true });
    });

    it('accepts stochrsi with only the mandatory output (TA-Lib defaults apply)', () => {
      expect(validate(withLeft({ type: 'stochrsi', output: 'd' }))).toEqual({ valid: true });
    });

    it('rejects the old stochrsi format (fastk/slowk/slowd, no period)', () => {
      const old = { type: 'stochrsi', fastk_period: 14, slowk_period: 3, slowd_period: 3, output: 'k' };
      expect(validate(withLeft(old)).valid).toBe(false);
    });

    it('rejects a stochrsi output other than k|d', () => {
      expect(validate(withLeft({ type: 'stochrsi', output: 'osc' })).valid).toBe(false);
    });

    it('rejects a "source" on stoch (it reads high/low/close)', () => {
      const node = { type: 'stoch', source: { type: 'field', name: 'close' }, output: 'k' };
      expect(validate(withLeft(node)).valid).toBe(false);
    });

    it('still accepts a plain stoch', () => {
      const node = { type: 'stoch', fastk_period: 14, slowk_period: 3, slowd_period: 3, output: 'd' };
      expect(validate(withLeft(node))).toEqual({ valid: true });
    });
  });

  it('rejects a non-object', () => {
    expect(validate('gt').valid).toBe(false);
  });

  it('keeps the error text short (bounded number of messages)', () => {
    const res = validate({ ...base, long: { type: 'and', operands: [{ type: 'x' }, { type: 'y' }] } });
    expect(!res.valid && res.errors.split('\n').length).toBeLessThanOrEqual(5);
  });
});
