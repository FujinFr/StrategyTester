// HTTP contract of POST /api/backtest/rule (Voie B, ADR-008 option A), through the real Nest
// pipeline (validation + filter). Candles are fixed: there is no real market source yet.
import fs from 'node:fs';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { ENV } from '../../src/config/config.constants';
import { MAX_RULE_BYTES } from '../../src/engine/interfaces/engine.interface'; // mirror of the C++ kMaxRuleBytes
import { configureApp } from '../../src/app.setup';
import type { ICandle } from '../../src/market-data/interfaces/candle.interface';
import { MarketDataRepository } from '../../src/market-data/repositories/market-data.repository';
import { RULE_SCHEMA_PATH, testEnv } from '../utils/test-env';

const env = testEnv;
const EXAMPLES_DIR = path.join(path.dirname(RULE_SCHEMA_PATH), 'examples');

// gt / lt (not crosses_*): SmaCrossover HOLDS Long while fast > slow, it does not fire on the cross bar only.
// Same tree as the C++ oracle in engine/tests/test_equivalence.cpp.
const smaRule = (fast: number, slow: number): string => JSON.stringify({
  version: 1,
  long: { type: 'gt', left: { type: 'sma', period: fast }, right: { type: 'sma', period: slow } },
  short: { type: 'lt', left: { type: 'sma', period: fast }, right: { type: 'sma', period: slow } },
});

const market = { coin: 'BTC', initialCapital: 10000, feeBps: 10, beginTime: 0, endTime: 2e9 };
const body = { ...market, ruleJson: smaRule(10, 30) };

const fixedCandles: ICandle[] = Array.from({ length: 400 }, (_, k) => {
  const p = 100 + k + 5 * Math.sin(k / 10);
  return { time: 1577836800 + k * 86400, open: p, high: p, low: p, close: p, volume: 1000 };
});

async function createApp(candles?: ICandle[]): Promise<INestApplication> {
  let builder = Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ENV).useValue(env);
  if (candles) {
    builder = builder.overrideProvider(MarketDataRepository).useValue({ findCandles: async () => candles });
  }
  const app = (await builder.compile()).createNestApplication({ logger: false });
  configureApp(app);
  return app.init();
}

describe('POST /api/backtest/rule', () => {
  let app: INestApplication;
  beforeAll(async () => { app = await createApp(fixedCandles); });
  afterAll(async () => { await app.close(); });

  const post = (payload: object) => request(app.getHttpServer()).post('/api/backtest/rule').send(payload);

  it('answers 200 with metrics, equity and trades', async () => {
    const res = await post(body);
    expect(res.status).toBe(200);
    expect(res.body.equity).toHaveLength(400);
    expect(res.body.trades.length).toBeGreaterThan(0);
    expect(res.body.metrics.numTrades).toBe(res.body.trades.length);
  });

  it('gives exactly the same result as Voie A SmaCrossover(10, 30) on the same candles', async () => {
    const ruleRes = await post(body);
    const voieA = await request(app.getHttpServer()).post('/api/backtest')
      .send({ ...market, strategyId: 0, params: [10, 30] });
    expect(voieA.status).toBe(200);
    // TA_SMA and the rolling sum add in a different order: exact on trades, 1e-9-close on numbers
    expect(ruleRes.body.trades.map((t: { side: string; entryTime: number; exitTime: number }) =>
      [t.side, t.entryTime, t.exitTime])).toEqual(voieA.body.trades.map(
      (t: { side: string; entryTime: number; exitTime: number }) => [t.side, t.entryTime, t.exitTime]));
    for (const [key, value] of Object.entries(voieA.body.metrics as Record<string, number>)) {
      expect(ruleRes.body.metrics[key]).toBeCloseTo(value, 9);
    }
    ruleRes.body.equity.forEach((p: { time: number; equity: number }, k: number) => {
      expect(p.time).toBe(voieA.body.equity[k].time);
      expect(p.equity).toBeCloseTo(voieA.body.equity[k].equity, 6);
    });
  });

  it('answers 400 with engineCode 5 and the JSON path on an invalid rule', async () => {
    const res = await post({ ...body, ruleJson: smaRule(0, 30) });
    expect(res.status).toBe(400);
    expect(res.body.engineCode).toBe(5);
    expect(res.body.detail).toMatch(/long\.left\.period/);
  });

  // Multi-output indicators (S10-1). Only the 200 is checked: fixedCandles has a constant volume,
  // so the Bollinger volume condition never fires and the rule may well make no trade.
  it.each(['03-macd-filtre-tendance.json', '04-bollinger-volume.json'])(
    'runs the schema example %s end to end (200, finite metrics)', async (file) => {
      const ruleJson: string = fs.readFileSync(path.join(EXAMPLES_DIR, file), 'utf8');
      const res = await post({ ...market, ruleJson });
      expect(res.status).toBe(200);
      expect(res.body.equity).toHaveLength(fixedCandles.length);
      for (const value of Object.values(res.body.metrics as Record<string, number>)) {
        expect(Number.isFinite(value)).toBe(true);
      }
    });

  it('answers 400 with engineCode 5 and the JSON path when MACD fast_period >= slow_period', async () => {
    const macd = { type: 'macd', fast_period: 26, slow_period: 12, signal_period: 9, output: 'macd' };
    const ruleJson = JSON.stringify({
      version: 1,
      long: { type: 'gt', left: macd, right: { type: 'const', value: 0 } },
    });
    const res = await post({ ...body, ruleJson });
    expect(res.status).toBe(400);
    expect(res.body.engineCode).toBe(5);
    expect(res.body.detail).toMatch(/fast_period/);
  });

  // OHLCV catalogue (S10-3): the leaves read high/low/close/volume straight from the candles
  const gtZero = (node: object): string => JSON.stringify({
    version: 1,
    long: { type: 'gt', left: node, right: { type: 'const', value: 0 } },
  });

  it('runs a rule with mfi, obv and ad end to end (200, finite metrics)', async () => {
    const ruleJson = JSON.stringify({
      version: 1,
      long: { type: 'and', operands: [
        { type: 'gt', left: { type: 'mfi', period: 14 }, right: { type: 'const', value: 50 } },
        { type: 'gt', left: { type: 'obv' }, right: { type: 'sma', period: 20, source: { type: 'obv' } } },
      ] },
      short: { type: 'lt', left: { type: 'ad' }, right: { type: 'const', value: 0 } },
    });
    const res = await post({ ...market, ruleJson });
    expect(res.status).toBe(200);
    expect(res.body.equity).toHaveLength(fixedCandles.length);
    for (const value of Object.values(res.body.metrics as Record<string, number>)) {
      expect(Number.isFinite(value)).toBe(true);
    }
  });

  it.each([
    [{ type: 'sar', acceleration: 0.5, maximum: 0.1 }, /acceleration/],
    [{ type: 'ultosc', period1: 28, period2: 14, period3: 7 }, /strictly increasing/],
    [{ type: 'adosc', fast_period: 10, slow_period: 3 }, /fast_period/],
  ])('answers 400 with engineCode 5 and the JSON path on the incoherent %j', async (node, detail) => {
    const res = await post({ ...market, ruleJson: gtZero(node) });
    expect(res.status).toBe(400);
    expect(res.body.engineCode).toBe(5);
    expect(res.body.detail).toMatch(/long\.left/);
    expect(res.body.detail).toMatch(detail);
  });

  it('refuses text that is not a JSON object/array at the door (DTO, engineCode -1)', async () => {
    for (const ruleJson of ['{not json', '42', '"a string"', 'null', '{"a":1} trailing']) {
      const res = await post({ ...body, ruleJson });
      expect(res.status).toBe(400);
      expect(res.body.engineCode).toBe(-1);
      expect(res.body.detail).toMatch(/ruleJson/);
    }
  });

  it('answers 400 with engineCode 5 on hostile or unsupported rules', async () => {
    // built as text: JSON.stringify itself would overflow the JS stack; 1 000 levels stays under the 64 KiB cap
    const leaf = '{"type":"gt","left":{"type":"const","value":1},"right":{"type":"const","value":0}}';
    const deep = '{"type":"not","operand":'.repeat(1000) + leaf + '}'.repeat(1000);
    const base = JSON.parse(smaRule(10, 30));
    for (const ruleJson of [
      `{"version":1,"long":${deep}}`, // nesting far beyond the parser cap: no stack overflow
      JSON.stringify({ ...base, long: { type: 'teleport' } }),
      JSON.stringify({ version: 1, short: base.short }), // missing long
      JSON.stringify({ ...base, version: 2 }),
    ]) {
      const res = await post({ ...body, ruleJson });
      expect(res.status).toBe(400);
      expect(res.body.engineCode).toBe(5);
    }
  });

  it('answers 400 with engineCode 1 when the rule is valid but the window is too short', async () => {
    // lookback 4999 >= 400 candles: RuleStrategy refuses (invalid_argument → USER_VALUE_INCORRECT, not a rule error)
    const res = await post({ ...body, ruleJson: smaRule(10, 5000) });
    expect(res.status).toBe(400);
    expect(res.body.engineCode).toBe(1);
  });

  it('keeps a non-ASCII (UTF-8) rule intact up to the engine', async () => {
    const named = JSON.stringify({ ...JSON.parse(smaRule(10, 30)), name: 'Croisement été — 均线 📈' });
    const res = await post({ ...body, ruleJson: named });
    expect(res.status).toBe(200);
  });

  it('answers 400 with engineCode -1 on an invalid body (DTO)', async () => {
    const tooBig = ' '.repeat(MAX_RULE_BYTES - 1) + 'éé'; // 64 KiB + 3 bytes, fewer chars than the limit
    for (const bad of [
      { ruleJson: undefined },
      { ruleJson: 42 },
      { ruleJson: JSON.parse(smaRule(10, 30)) }, // an object, not the JSON text
      { ruleJson: ' '.repeat(MAX_RULE_BYTES + 1) }, // all ASCII, one byte over
      { ruleJson: '' },
      { ruleJson: tooBig },
      { ruleJson: smaRule(10, 30) + '\u0000' }, // a NUL would truncate the C string
      { ruleJson: '\u0000' + smaRule(10, 30) },
      { ruleJson: smaRule(10, 30).replace(',', ',\u0000') },
      { feeBps: 1e308 },
      { initialCapital: 0 },
      { endTime: 0 },
    ]) {
      const res = await post({ ...body, ...bad });
      expect(res.status).toBe(400);
      expect(res.body.engineCode).toBe(-1);
    }
  });

  it('accepts a rule of exactly the byte limit (DTO lets it through to the engine)', async () => {
    const rule = smaRule(10, 30);
    const padded = rule + ' '.repeat(MAX_RULE_BYTES - Buffer.byteLength(rule)); // trailing spaces = valid JSON
    const res = await post({ ...body, ruleJson: padded });
    expect(res.status).toBe(200);
  });

  it('refuses a body over the HTTP size limit before validation (413)', async () => {
    const res = await post({ ...body, ruleJson: ' '.repeat(200 * 1024) });
    expect(res.status).toBe(413);
    expect(res.body.engineCode).toBe(-1);
  });

  it('answers 400 (not 500) on a body that is not valid JSON', async () => {
    const res = await request(app.getHttpServer()).post('/api/backtest/rule')
      .set('Content-Type', 'application/json').send('{oops');
    expect(res.status).toBe(400);
    expect(res.body.engineCode).toBe(-1);
  });

  it('answers 503 when Hyperliquid is unreachable', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    const real = await createApp();
    try {
      const res = await request(real.getHttpServer()).post('/api/backtest/rule').send(body);
      expect(res.status).toBe(503);
    } finally {
      jest.restoreAllMocks();
      await real.close();
    }
  });
});

// Multi-output indicators, wave 2 (S10-2): stoch / stochrsi / aroon. Separate describe to merge cleanly with S10-1.
describe('POST /api/backtest/rule — stoch / stochrsi (S10-2)', () => {
  let app: INestApplication;
  beforeAll(async () => { app = await createApp(fixedCandles); });
  afterAll(async () => { await app.close(); });

  const post = (payload: object) => request(app.getHttpServer()).post('/api/backtest/rule').send(payload);
  const longOnly = (left: object) => JSON.stringify({
    version: 1,
    long: { type: 'gt', left, right: { type: 'const', value: 50 } },
  });

  // Only the 200 + finite metrics are checked: the example may make no trade on fixedCandles (high = low = close).
  it('runs the schema example 05-stoch-filtre-volatilite.json end to end (200, finite metrics)', async () => {
    const ruleJson = fs.readFileSync(path.join(EXAMPLES_DIR, '05-stoch-filtre-volatilite.json'), 'utf8');
    const res = await post({ ...market, ruleJson });
    expect(res.status).toBe(200);
    expect(res.body.equity).toHaveLength(fixedCandles.length);
    for (const value of Object.values(res.body.metrics as Record<string, number>)) {
      expect(Number.isFinite(value)).toBe(true);
    }
  });

  it('accepts the new stochrsi format (source, period, fastk_period, fastd_period, output)', async () => {
    const stochrsi = {
      type: 'stochrsi', source: { type: 'field', name: 'close' },
      period: 14, fastk_period: 5, fastd_period: 3, output: 'k',
    };
    const res = await post({ ...market, ruleJson: longOnly(stochrsi) });
    expect(res.status).toBe(200);
  });

  it('answers 400 with engineCode 5 on the old stochrsi format (slowk_period, no period)', async () => {
    // refused by the C++ parser (unknown key), not by ajv: ajv only guards /api/strategy/parse
    const old = { type: 'stochrsi', fastk_period: 14, slowk_period: 3, slowd_period: 3, output: 'k' };
    const res = await post({ ...market, ruleJson: longOnly(old) });
    expect(res.status).toBe(400);
    expect(res.body.engineCode).toBe(5);
    expect(res.body.detail).toMatch(/long\.left/);
  });
});
