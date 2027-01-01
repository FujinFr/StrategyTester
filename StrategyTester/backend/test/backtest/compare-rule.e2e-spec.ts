// HTTP contract of POST /api/backtest/rule/compare, through the real Nest pipeline and the real engine.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { MarketDataRequestError, MarketDataUnavailableError } from '../../src/market-data/errors/market-data.errors';
import { MAX_COMPARISON_MS } from '../../src/backtest/interfaces/comparison.interface';
import { WIPED_OUT } from '../../src/backtest/interfaces/portfolio.interface';
import type { ICandle, ICandleWindow } from '../../src/market-data/interfaces/candle.interface';
import { MarketDataRepository } from '../../src/market-data/repositories/market-data.repository';
import { MARKET, createTestApp } from '../utils/test-app';
import { testEnv } from '../utils/test-env';

const longWhenAbove = (right: object): string => JSON.stringify({
  version: 1, long: { type: 'gt', left: { type: 'field', name: 'close' }, right },
});
/** Always long: the return of the rule follows the one of the coin. */
const ALWAYS_LONG: string = longWhenAbove({ type: 'const', value: 0 });

/** Always short: ruined by a coin that more than doubles. */
const ALWAYS_SHORT: string = JSON.stringify({
  version: 1, long: { type: 'lt', left: { type: 'field', name: 'close' }, right: { type: 'const', value: 0 } },
  short: { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'const', value: 0 } },
});

const trend = (step: number, count = 100): ICandle[] => Array.from({ length: count }, (_, k) => {
  const price = 100 + step * k;
  return { time: 1577836800 + k * 86400, open: price, high: price, low: price, close: price, volume: 1000 };
});
const CANDLES: Record<string, ICandle[]> = { UP: trend(1), FAST: trend(3), DOWN: trend(-0.5), SHORT: trend(1, 5) };
/** Triples, then comes back: the account goes below zero on the way only. */
CANDLES.SPIKE = trend(0).map((candle, k) => (k === 50 ? { ...candle, open: 300, high: 300, low: 300, close: 300 } : candle));

describe('POST /api/backtest/rule/compare', () => {
  let app: INestApplication;
  let windows: ICandleWindow[];
  let running = 0;
  let maxRunning = 0;

  const findCandles = async (window: ICandleWindow): Promise<ICandle[]> => {
    windows.push(window);
    maxRunning = Math.max(maxRunning, ++running);
    await new Promise((resolve) => setImmediate(resolve));
    running--;
    if (window.coin === 'OFF') throw new MarketDataUnavailableError('Hyperliquid is down');
    const candles: ICandle[] | undefined = CANDLES[window.coin];
    if (!candles) throw new MarketDataRequestError(`unknown coin ${window.coin}`);
    return candles;
  };

  beforeAll(async () => {
    app = await createTestApp(testEnv, undefined, [{ provide: MarketDataRepository, useValue: { findCandles } }]);
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(() => { windows = []; maxRunning = 0; });

  const market = { ...MARKET, coin: undefined, ruleJson: ALWAYS_LONG };
  const post = (coins: unknown, more: object = {}) => request(app.getHttpServer())
    .post('/api/backtest/rule/compare').send({ ...market, coins, ...more });

  it('gives each coin the metrics of /api/backtest/rule, in the order asked', async () => {
    const res = await post(['FAST', 'DOWN', 'UP']);
    expect(res.status).toBe(200);
    expect(res.body.coins.map((c: { coin: string }) => c.coin)).toEqual(['FAST', 'DOWN', 'UP']);
    for (const { coin, metrics, holdingPct, error } of res.body.coins) {
      const alone = await request(app.getHttpServer()).post('/api/backtest/rule').send({ ...market, coin });
      expect(alone.status).toBe(200);
      expect(metrics).toEqual(alone.body.metrics);
      expect(holdingPct).toBe(alone.body.buyAndHold.metrics.totalReturnPct);
      expect(error).toBeNull();
    }
  });

  it('sums up: median return (the middle one, or the mean of the two) and share of winning coins', async () => {
    const three = (await post(['FAST', 'DOWN', 'UP'])).body;
    const [fast, down, up] = three.coins
      .map((c: { metrics: { totalReturnPct: number } }) => c.metrics.totalReturnPct) as [number, number, number];
    expect(down).toBeLessThan(0);
    expect(three.medianReturnPct).toBe(up);
    expect(three.winningCoinsPct).toBeCloseTo(200 / 3, 9);
    const two = (await post(['FAST', 'DOWN'])).body;
    expect(two.medianReturnPct).toBeCloseTo((fast + down) / 2, 9);
    expect(two.winningCoinsPct).toBe(50);
  });

  it('counts the coins on which the rule did better than holding, a tie not being better', async () => {
    const neverIn = (await post(['FAST', 'DOWN', 'UP'], { ruleJson: longWhenAbove({ type: 'const', value: 1e9 }) })).body;
    expect(neverIn.coins.map((c: { metrics: { totalReturnPct: number } }) => c.metrics.totalReturnPct)).toEqual([0, 0, 0]);
    expect(neverIn.winningCoinsPct).toBe(0);
    expect(neverIn.beatingHoldingPct).toBeCloseTo(100 / 3, 9); // DOWN only
    expect((await post(['FAST', 'DOWN', 'UP'])).body.beatingHoldingPct).toBe(0); // the rule holds: same figures
  });

  it('a coin that cannot be tested says why, does not stop the others and is out of the summary', async () => {
    const res = await post(['NOPE', 'SHORT', 'UP'], { ruleJson: longWhenAbove({ type: 'sma', period: 10 }) });
    expect(res.status).toBe(200);
    const [nope, short, up] = res.body.coins;
    expect(nope).toEqual({ coin: 'NOPE', metrics: null, holdingPct: null, error: 'unknown coin NOPE' });
    expect(short).toEqual({ coin: 'SHORT', metrics: null, holdingPct: null, error: expect.stringMatching(/\b5\b/) }); // 5 candles for an average of 10
    expect(up.error).toBeNull();
    expect(res.body.medianReturnPct).toBe(up.metrics.totalReturnPct);
    expect(res.body.winningCoinsPct).toBe(100);
  });

  it('a coin that ruins a short is an error of that coin only', async () => {
    const res = await post(['FAST', 'SPIKE', 'DOWN'], { ruleJson: ALWAYS_SHORT });
    expect(res.status).toBe(200);
    const [fast, spike, down] = res.body.coins;
    expect(fast).toEqual({ coin: 'FAST', metrics: null, holdingPct: null, error: expect.any(String) }); // 100 → 397: refused by the engine itself
    expect(fast.error).not.toBe(WIPED_OUT);
    expect(spike).toEqual({ coin: 'SPIKE', metrics: null, holdingPct: null, error: WIPED_OUT });
    expect(down.metrics.totalReturnPct).toBeGreaterThan(0);
    expect(res.body.winningCoinsPct).toBe(100);
  });

  it('has no summary when no coin could be tested', async () => {
    const res = await post(['NOPE', 'NOPE2']);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ medianReturnPct: null, winningCoinsPct: null, beatingHoldingPct: null });
  });

  it('asks the same window for every coin, one at a time', async () => {
    await post(['UP', 'DOWN', 'FAST'], { interval: '4h' });
    const window = { interval: '4h', begin: MARKET.beginTime, end: MARKET.endTime };
    expect(windows).toEqual(['UP', 'DOWN', 'FAST'].map((coin) => ({ ...window, coin })));
    expect(maxRunning).toBe(1);
  });

  it('an invalid rule or a source that is down fails the whole request, at once', async () => {
    const invalid = await post(['UP', 'DOWN'], { ruleJson: '{"version":1,"long":{"type":"teleport"}}' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.engineCode).toBe(5);
    expect(windows).toHaveLength(1);
    expect((await post(['UP', 'OFF'])).status).toBe(503);
  });

  it('stops when it takes too long, instead of going through every coin', async () => {
    const start: number = Date.now();
    const clock = jest.spyOn(Date, 'now').mockImplementation(() => start + windows.length * 2 * MAX_COMPARISON_MS);
    const res = await post(['UP', 'DOWN', 'FAST']);
    clock.mockRestore();
    expect(res.status).toBe(503);
    expect(windows).toHaveLength(1);
  });

  it('answers 400 on a bad list of coins or a bad shared field', async () => {
    const eleven = Array.from({ length: 11 }, (_, k) => `C${k}`);
    for (const coins of [undefined, 'BTC', ['UP'], ['UP', 'UP'], ['UP', 42], ['UP', '../x'], eleven]) {
      const res = await post(coins);
      expect(res.status).toBe(400);
      expect(res.body.engineCode).toBe(-1);
    }
    // the validators inherited from /rule still apply
    for (const more of [{ feeBps: -1 }, { endTime: 0 }, { ruleJson: '42' }, { interval: '7m' }]) {
      expect((await post(['UP', 'DOWN'], more)).status).toBe(400);
    }
    expect(windows).toEqual([]);
  });
});

describe('POST /api/backtest/rule/compare, rate limit', () => {
  it('has its own limit, a quarter of the backtests, and leaves the backtests their budget', async () => {
    const findCandles = async (): Promise<ICandle[]> => trend(1);
    const app: INestApplication = await createTestApp({ ...testEnv, BACKTEST_RATE_LIMIT_PER_MIN: 8 }, undefined,
      [{ provide: MarketDataRepository, useValue: { findCandles } }]);
    const send = (path: string, body: object) => request(app.getHttpServer()).post(path).send({ ...MARKET, ruleJson: ALWAYS_LONG, ...body });
    const compare = () => send('/api/backtest/rule/compare', { coin: undefined, coins: ['UP', 'DOWN'] });
    expect([(await compare()).status, (await compare()).status, (await compare()).status]).toEqual([200, 200, 429]);
    expect((await send('/api/backtest/rule', {})).status).toBe(200);
    await app.close();
  });
});
