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

  describe('OHLCV catalogue (trange, obv, ad, adosc, mfi, price transforms, sar, ultosc)', () => {
    const rule = (node: object) => ({ ...base, long: { type: 'gt', left: node, right: { type: 'const', value: 0 } } });

    it.each([
      { type: 'trange' },
      { type: 'obv' },
      { type: 'ad' },
      { type: 'adosc' },
      { type: 'adosc', fast_period: 3, slow_period: 10 },
      { type: 'mfi', period: 14 },
      { type: 'avgprice' },
      { type: 'medprice' },
      { type: 'typprice' },
      { type: 'wclprice' },
      { type: 'sar' },
      { type: 'sar', acceleration: 0.02, maximum: 0.2 },
      { type: 'ultosc' },
      { type: 'ultosc', period1: 7, period2: 14, period3: 28 },
      { type: 'atr', period: 14 },
      { type: 'sma', period: 20, source: { type: 'obv' } }, // a leaf is a valid source
    ])('accepts %j', (node) => {
      expect(validate(rule(node))).toEqual({ valid: true });
    });

    it.each<[object, string]>([
      [{ type: 'trange', period: 14 }, 'trange takes no period'],
      [{ type: 'obv', period: 14 }, 'obv takes no period'],
      [{ type: 'obv', source: { type: 'field', name: 'close' } }, 'obv reads close, no source'],
      [{ type: 'ad', period: 14 }, 'ad takes no period'],
      [{ type: 'mfi' }, 'mfi needs its period'],
      [{ type: 'mfi', period: 0 }, 'mfi period 0'],
      [{ type: 'adosc', period: 10 }, 'adosc takes fast_period/slow_period, not period'],
      [{ type: 'atr' }, 'atr needs its period'],
      [{ type: 'avgprice', period: 5 }, 'price transforms take no parameter'],
      [{ type: 'sar', acceleration: 0 }, 'sar acceleration must be > 0'],
      [{ type: 'sar', maximum: 1.5 }, 'sar maximum must be <= 1'],
      [{ type: 'ultosc', period4: 3 }, 'ultosc has three periods only'],
      [{ type: 'ultosc', period1: 0 }, 'ultosc period 0'],
      [{ type: 'trange', source: { type: 'field', name: 'close' } }, 'trange reads high/low/close, no source'],
      [{ type: 'ad', source: { type: 'field', name: 'close' } }, 'ad takes no source'],
      [{ type: 'ad', fast_period: 3 }, 'ad takes no fast_period'],
      [{ type: 'adosc', fast_period: 0 }, 'adosc fast_period 0'],
      [{ type: 'adosc', slow_period: 5001 }, 'adosc slow_period above the period bound'],
      [{ type: 'adosc', fast_period: 3.5 }, 'adosc fast_period must be an integer'],
      [{ type: 'adosc', source: { type: 'field', name: 'close' } }, 'adosc takes no source'],
      [{ type: 'mfi', period: 5001 }, 'mfi period above the period bound'],
      [{ type: 'mfi', period: 14.5 }, 'mfi period must be an integer'],
      [{ type: 'mfi', period: 14, source: { type: 'field', name: 'close' } }, 'mfi takes no source'],
      [{ type: 'medprice', source: { type: 'field', name: 'close' } }, 'medprice takes no source'],
      [{ type: 'sar', acceleration: 1.5 }, 'sar acceleration must be <= 1'],
      [{ type: 'sar', maximum: 0 }, 'sar maximum must be > 0'],
      [{ type: 'sar', acceleration: '0.02' }, 'sar acceleration must be a number'],
      [{ type: 'sar', period: 14 }, 'sar takes no period'],
      [{ type: 'ultosc', period3: 5001 }, 'ultosc period3 above the period bound'],
      [{ type: 'ultosc', period2: 14.5 }, 'ultosc period2 must be an integer'],
      [{ type: 'ultosc', period1: '7' }, 'ultosc period1 must be a number'],
    ])('rejects %j (%s)', (node) => {
      expect(validate(rule(node)).valid).toBe(false);
    });

    // cross-field rules JSON Schema cannot express: the engine refuses them (code 5), see schema/README.md § Sémantique
    it.each([
      { type: 'sar', acceleration: 0.5, maximum: 0.1 },
      { type: 'ultosc', period1: 28, period2: 14, period3: 7 },
      { type: 'adosc', fast_period: 10, slow_period: 3 },
    ])('lets the engine refuse %j (not a schema rule)', (node) => {
      expect(validate(rule(node))).toEqual({ valid: true });
    });
  });

  // The repair loop only runs ajv: a minimum the schema lets through but the engine refuses would show the user
  // a "valid" rule and then a 400 at the backtest. schema/period-minimums.json is the SINGLE source of the
  // minimums, shared with engine/tests/test_parser.cpp (which checks the engine side of the same rows).
  describe('period minimums = engine minimums (schema/period-minimums.json)', () => {
    interface IMinimumRow {
      id: string;
      node: { type: string } & Record<string, unknown>;
      field: string;
      min: number;
    }
    const table: IMinimumRow[] = JSON.parse(
      fs.readFileSync(path.join(path.dirname(RULE_SCHEMA_PATH), 'period-minimums.json'), 'utf8'),
    ).minimums;
    const wrap = (node: object) => ({ version: 1, long: { type: 'gt', left: node, right: { type: 'const', value: 0 } } });
    const withPeriod = (row: IMinimumRow, value: number) => wrap({ ...row.node, [row.field]: value });

    it.each(table.map((row) => [row.id, row] as const))('%s: refuses one below the minimum, accepts the minimum', (_, row) => {
      expect(validate(withPeriod(row, row.min - 1)).valid).toBe(false);
      expect(validate(withPeriod(row, row.min))).toEqual({ valid: true });
    });

    it('names the JSON path of the refused period', () => {
      const row = table.find((r) => r.id === 'mfi.period') as IMinimumRow;
      const res = validate(withPeriod(row, row.min - 1));
      expect(res.valid).toBe(false);
      expect(!res.valid && res.errors).toMatch(/\/long\/left\/period/);
    });

    // A new period field added to the schema without a row in the table would escape both tests.
    it('has a row for every period field of every value node of the schema', () => {
      const defs = (schema as { $defs: Record<string, { properties?: Record<string, unknown> }> }).$defs;
      const fields = new Set<string>();
      for (const [name, def] of Object.entries(defs)) {
        if (!name.startsWith('v_') || !def.properties) continue;
        const typeProp = def.properties.type as { const?: string; enum?: string[] };
        const types = typeProp.enum ?? (typeProp.const ? [typeProp.const] : []);
        for (const field of Object.keys(def.properties).filter((f) => /period/.test(f))) {
          types.forEach((type) => fields.add(`${type}.${field}`));
        }
      }
      expect([...fields].sort()).toEqual(table.map((row) => row.id).sort());
    });
  });
});
