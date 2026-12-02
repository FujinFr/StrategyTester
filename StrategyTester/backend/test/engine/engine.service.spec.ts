// Port of EngineBridgeTest.java + EngineErrorCodesTest.java — same candles, same numbers.
// Needs the built lib (`make build-engine`).
import { EngineService } from '../../src/engine/services/engine.service';
import { InvalidCandleLayoutError, InvalidRuleError, InvalidUserValueError, UnknownStrategyError } from '../../src/engine/errors/engine.errors';
import { EngineCode, ESide } from '../../src/engine/interfaces/engine.interface';
import { NativeEngineProvider } from '../../src/engine/providers/native-engine.provider';
import { libPath } from '../utils/lib-path';

const engine = new EngineService(new NativeEngineProvider({ PORT: 0, ENGINE_LIB_PATH: libPath(), CORS_ORIGIN: '', HYPERLIQUID_INFO_URL: 'https://hl.test/info' }));
const T0 = 1577836800; // 2020-01-01 UTC
const sma = (params: number[], initialCapital = 10000) => ({ strategyId: 0, params, initialCapital, feeBps: 10 });

/** Same candles as test_api.cpp: close = 15000 * (1 + 0.0006k + 0.05 sin(k/12)). */
function syntheticCandles(n: number): Float64Array {
  const c = new Float64Array(6 * n);
  for (let k = 0; k < n; k++) {
    const close = 15000 * (1 + 0.0006 * k + 0.05 * Math.sin(k / 12));
    c.set([T0 + k * 86400, close, close, close, close, 1000], 6 * k);
  }
  return c;
}

/** Linear prices 100 + k (EngineErrorCodesTest). */
function linearCandles(n: number): Float64Array {
  const c = new Float64Array(6 * n);
  for (let k = 0; k < n; k++) {
    const p = 100 + k;
    c.set([T0 + k * 86400, p, p, p, p, 1000], 6 * k);
  }
  return c;
}

async function codeOf(run: () => Promise<unknown>): Promise<number | undefined> {
  try { await run(); } catch (e) { return (e as { code?: number }).code; }
  return undefined;
}

describe('EngineService — same numbers as the native engine (EngineBridgeTest.java)', () => {
  const n = 400;
  let res: Awaited<ReturnType<typeof engine.run>>;
  beforeAll(async () => { res = await engine.run(syntheticCandles(n), sma([10, 30])); });

  it('metrics', () => {
    // 40.1293 before 22/11/2026: the open position at the end now pays its exit fee
    expect(res.metrics.totalReturnPct).toBeCloseTo(39.9889, 1);
    expect(res.metrics.numTrades).toBe(11);
  });

  it('equity curve', () => {
    expect(res.equity).toHaveLength(n);
    expect(res.equity[0]!.equity).toBeCloseTo(10000, 2);
    expect(Math.abs(res.equity[n - 1]!.equity - 13998.89)).toBeLessThan(0.5); // was 14012.93 (exit fee)
    expect(res.equity[0]!.time).toBe(T0);
  });

  it('first trade', () => {
    expect(res.trades).toHaveLength(11);
    const first = res.trades[0]!;
    expect(first.side).toBe(ESide.LONG);
    expect(Math.abs(first.entryPrice - 15718.85)).toBeLessThan(0.1);
    expect(Math.abs(first.exitPrice - 15482.28)).toBeLessThan(0.1);
    // net of its two fees since 22/11/2026 (-1.51 gross - 2 x 0.10 %)
    expect(Math.abs(first.returnPct - -1.70)).toBeLessThan(0.05);
  });
});

describe('EngineService — typed errors (EngineErrorCodesTest.java)', () => {
  it('nominal case: finite metrics', async () => {
    const r = await engine.run(linearCandles(400), sma([10, 30]));
    expect(Number.isFinite(r.metrics.totalReturnPct)).toBe(true);
    expect(Number.isFinite(r.metrics.sharpe)).toBe(true);
  });

  it('fast = 0 → InvalidUserValueError (rc 1)', async () => {
    const run = () => engine.run(linearCandles(50), sma([0, 30]));
    await expect(run()).rejects.toThrow(InvalidUserValueError);
    expect(await codeOf(run)).toBe(EngineCode.USER_VALUE_INCORRECT);
  });

  it('capital = 0 → InvalidUserValueError (rc 1)', async () => {
    await expect(engine.run(linearCandles(50), sma([10, 30], 0))).rejects.toThrow(InvalidUserValueError);
  });

  it('unknown strategy_id → UnknownStrategyError (rc 2)', async () => {
    const run = () => engine.run(linearCandles(50), { ...sma([10, 30]), strategyId: 9 });
    await expect(run()).rejects.toThrow(UnknownStrategyError);
    expect(await codeOf(run)).toBe(EngineCode.UNKNOWN_STRAT);
  });

  it('empty params → InvalidUserValueError (rc 1)', async () => {
    await expect(engine.run(linearCandles(50), sma([]))).rejects.toThrow(InvalidUserValueError);
  });

  it('unsorted candles → InvalidUserValueError (rc 1)', async () => {
    const c = linearCandles(50);
    for (let k = 0; k < 50; k++) c[6 * k] = T0 - k * 86400;
    await expect(engine.run(c, sma([10, 30]))).rejects.toThrow(InvalidUserValueError);
  });

  it('length not a multiple of 6 → refused before the native call', async () => {
    await expect(engine.run(new Float64Array([1, 2, 3]), sma([10, 30]))).rejects.toThrow(InvalidCandleLayoutError);
  });
});

describe('EngineService.runRule — contract v2 (run_backtest_rule)', () => {
  const smaRule = (fast: number, slow: number) => JSON.stringify({
    version: 1,
    long: { type: 'crosses_above', left: { type: 'sma', period: fast }, right: { type: 'sma', period: slow } },
    short: { type: 'crosses_below', left: { type: 'sma', period: fast }, right: { type: 'sma', period: slow } },
  });
  const rule = (ruleJson: string) => ({ ruleJson, initialCapital: 10000, feeBps: 10 });

  it('SMA 10/30 rule: finite metrics, one equity point per candle', async () => {
    const r = await engine.runRule(syntheticCandles(400), rule(smaRule(10, 30)));
    expect(r.equity).toHaveLength(400);
    expect(Number.isFinite(r.metrics.totalReturnPct)).toBe(true);
    expect(r.metrics.numTrades).toBeGreaterThan(0);
  });

  it('malformed JSON → InvalidRuleError (rc 5) with the engine message', async () => {
    const run = () => engine.runRule(syntheticCandles(100), rule('{not json'));
    await expect(run()).rejects.toThrow(InvalidRuleError);
    expect(await codeOf(run)).toBe(EngineCode.INVALID_RULE);
  });

  it('bad period → message carries the JSON path', async () => {
    const run = () => engine.runRule(syntheticCandles(100), rule(smaRule(0, 30)));
    await expect(run()).rejects.toThrow(InvalidRuleError);
    await expect(run()).rejects.toThrow(/long\.left\.period/);
  });

  // NUM-07: a strategy flipping side on every bar closes ~n trades; with max_trades = n/2
  // half of them were dropped while the engine still answered ST_OK.
  it('flip on every bar: no trade is dropped (NUM-07)', async () => {
    const n = 400;
    const c = new Float64Array(6 * n);
    for (let k = 0; k < n; k++) {
      const p = k % 2 === 0 ? 100 : 101;
      c.set([T0 + k * 86400, p, p, p, p, 1000], 6 * k);
    }
    const threshold = { type: 'const', value: 100.5 };
    const close = { type: 'field', name: 'close' };
    const flip = JSON.stringify({
      version: 1,
      long: { type: 'crosses_above', left: close, right: threshold },
      short: { type: 'crosses_below', left: close, right: threshold },
    });
    const r = await engine.runRule(c, rule(flip));
    expect(r.metrics.numTrades).toBeGreaterThan(n / 2);
    expect(r.trades).toHaveLength(r.metrics.numTrades);
  });
});

describe('EngineService — the native call runs off the event loop (koffi async)', () => {
  it('a timer queued during a backtest fires before the backtest resolves', async () => {
    let timerFired = false;
    setImmediate(() => { timerFired = true; });
    const pending = engine.run(syntheticCandles(200_000), sma([10, 30]));
    await pending;
    // synchronous call: run() finishes before the event loop turns → the flag would still be false
    expect(timerFired).toBe(true);
  });

  it('concurrent backtests keep their own buffers (same numbers as one at a time)', async () => {
    const [a, b] = await Promise.all([
      engine.run(syntheticCandles(400), sma([10, 30])),
      engine.run(linearCandles(400), sma([10, 30])),
    ]);
    expect(a.metrics.totalReturnPct).toBeCloseTo(39.9889, 1);
    expect(a.trades).toHaveLength(11);
    const alone = await engine.run(linearCandles(400), sma([10, 30]));
    expect(b.metrics).toEqual(alone.metrics);
  });
});
