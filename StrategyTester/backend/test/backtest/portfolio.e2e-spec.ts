// HTTP contract of POST /api/backtest/rule/portfolio, through the real Nest pipeline and the real engine.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { WIPED_OUT } from '../../src/backtest/interfaces/portfolio.interface';
import { correlation } from '../../src/backtest/utils/portfolio.utils';
import type { IBacktestReport } from '../../src/backtest/interfaces/backtest.interface';
import { MarketDataRequestError, MarketDataUnavailableError } from '../../src/market-data/errors/market-data.errors';
import type { ICandle, ICandleWindow } from '../../src/market-data/interfaces/candle.interface';
import { MarketDataRepository } from '../../src/market-data/repositories/market-data.repository';
import { MARKET, createTestApp } from '../utils/test-app';
import { testEnv } from '../utils/test-env';

const close = { type: 'field', name: 'close' };
const constant = (value: number): object => ({ type: 'const', value });
const above = (left: object, right: object): object => ({ type: 'gt', left, right });
const NEVER: object = above(constant(0), constant(1));
const rule = (long: object, short?: object): string => JSON.stringify({ version: 1, long, short });

const HOLD: string = rule(above(close, constant(0)));
/** Another text, the same positions as HOLD. */
const HOLD_TWIN: string = rule(above(close, constant(1)));
const SHORT: string = rule(NEVER, above(close, constant(0)));
const TREND: string = rule(above({ type: 'sma', period: 5 }, { type: 'sma', period: 20 }));
const IDLE: string = rule(NEVER);
const UNKNOWN_NODE: string = rule({ type: 'teleport' });
const TOO_LONG: string = rule(above(close, { type: 'sma', period: 5000 }));

const HOUR = 3600;
const CANDLES: ICandle[] = Array.from({ length: 200 }, (_, k) => {
  const price = 100 + 0.2 * k + 8 * Math.sin(k / 7);
  return { time: 1577836800 + k * 4 * HOUR, open: price, high: price, low: price, close: price, volume: 1000 };
});

const priced = (priceAt: (k: number) => number): ICandle[] => CANDLES.map((candle, k) => {
  const price = priceAt(k);
  return { ...candle, open: price, high: price, low: price, close: price };
});
/** The price is multiplied by 4: a short ends below zero, which the engine cannot measure. */
const PUMP: ICandle[] = priced((k) => 100 + 1.5 * k);
/** Up to 2.5 times the first price, then back: a short goes below zero on the way. */
const SPIKE: ICandle[] = priced((k) => 100 + 1.5 * Math.min(k, 200 - k));

describe('POST /api/backtest/rule/portfolio', () => {
  let app: INestApplication;
  let windows: ICandleWindow[];

  const findCandles = async (window: ICandleWindow): Promise<ICandle[]> => {
    windows.push(window);
    if (window.coin === 'OFF') throw new MarketDataUnavailableError('Hyperliquid is down');
    if (window.coin === 'GAPS') return CANDLES.filter((_, k) => k % 5 !== 3);
    if (window.coin === 'PUMP') return PUMP;
    if (window.coin === 'SPIKE') return SPIKE;
    if (window.coin === 'NOPE') throw new MarketDataRequestError('unknown coin NOPE');
    return CANDLES;
  };

  beforeAll(async () => {
    app = await createTestApp(testEnv, undefined, [{ provide: MarketDataRepository, useValue: { findCandles } }]);
  });
  afterAll(async () => { await app?.close(); });
  beforeEach(() => { windows = []; });

  const post = (rulesJson: unknown, more: object = {}) => request(app.getHttpServer())
    .post('/api/backtest/rule/portfolio').send({ ...MARKET, rulesJson, ...more });
  const alone = async (ruleJson: string, coin = 'BTC'): Promise<IBacktestReport> => {
    const res = await request(app.getHttpServer()).post('/api/backtest/rule').send({ ...MARKET, coin, ruleJson });
    expect(res.status).toBe(200);
    return res.body as IBacktestReport;
  };

  it('gives each rule the metrics of /api/backtest/rule, in the order asked, on candles fetched once', async () => {
    const rules = [TREND, HOLD, SHORT];
    const res = await post(rules, { interval: '4h' });
    expect(res.status).toBe(200);
    expect(windows).toEqual([{ coin: 'BTC', interval: '4h', begin: MARKET.beginTime, end: MARKET.endTime }]);
    expect(res.body.buyAndHold).toEqual((await alone(HOLD)).buyAndHold);
    for (const [k, ruleJson] of rules.entries()) {
      expect(res.body.rules[k]).toEqual({ metrics: (await alone(ruleJson)).metrics, error: null });
    }
  });

  // GAPS: candles are missing, the number of periods per year must still be the engine's
  it.each(['BTC', 'GAPS'])('two rules with the same positions on %s: correlation 1, and the combined figures are those of the engine', async (coin) => {
    const { body } = await post([HOLD, HOLD_TWIN], { coin });
    const { metrics, equity } = await alone(HOLD, coin);
    expect(body.correlations[0][1]).toBeCloseTo(1, 9);
    expect(metrics.sharpe).not.toBe(0);
    expect(metrics.maxDDPct).toBeGreaterThan(0);
    for (const key of ['totalReturnPct', 'maxDDPct', 'sharpe'] as const) {
      expect(body.combined.metrics[key]).toBeCloseTo(metrics[key], 9);
    }
    expect(body.combined.equity).toEqual(equity);
  });

  it('splits the capital: the combined curve is the mean of the curves, and opposite rules smooth it', async () => {
    const { body } = await post([HOLD, SHORT]);
    const [hold, short] = [await alone(HOLD), await alone(SHORT)];
    hold.equity.forEach(({ time, equity }, k) => {
      expect(body.combined.equity[k].time).toBe(time);
      expect(body.combined.equity[k].equity).toBeCloseTo((equity + short.equity[k]!.equity) / 2, 6);
    });
    expect(body.combined.metrics.totalReturnPct).toBeCloseTo((hold.metrics.totalReturnPct + short.metrics.totalReturnPct) / 2, 9);
    expect(body.combined.metrics.maxDDPct).toBeLessThan(Math.min(hold.metrics.maxDDPct, short.metrics.maxDDPct));
    expect(body.correlations[0][1]).toBeLessThan(-0.9);
    expect(body.correlations[1][0]).toBe(body.correlations[0][1]);
  });

  it('a rule that never trades is tested, but has no correlation, not even with itself', async () => {
    const { body } = await post([HOLD, IDLE]);
    expect(body.rules[1]).toMatchObject({ error: null, metrics: { numTrades: 0, totalReturnPct: 0 } });
    expect(body.correlations).toEqual([[expect.closeTo(1, 9), null], [null, null]]);
  });

  it('a rule that ends below zero is an error of that rule only', async () => {
    const res = await post([HOLD, SHORT], { coin: 'PUMP' });
    expect(res.status).toBe(200);
    expect(res.body.rules[1]).toEqual({ metrics: null, error: expect.any(String) });
    expect(res.body.rules[0].error).toBeNull();
    expect(res.body.combined.metrics.totalReturnPct).toBeCloseTo(res.body.rules[0].metrics.totalReturnPct, 9);
  });

  it('a rule that went below zero on the way is wiped out, and leaves the portfolio', async () => {
    const { body } = await post([HOLD, SHORT], { coin: 'SPIKE' });
    expect(body.rules[1]).toEqual({ metrics: null, error: WIPED_OUT });
    expect(body.correlations).toEqual([[expect.closeTo(1, 9), null], [null, null]]);
    expect(body.combined.metrics.totalReturnPct).toBeCloseTo(body.rules[0].metrics.totalReturnPct, 9);
  });

  it('correlates the returns per candle, not the levels', async () => {
    const { body } = await post([TREND, HOLD]);
    const returns = async (ruleJson: string) => {
      const { equity } = await alone(ruleJson);
      return equity.slice(1).map((point, k) => point.equity / equity[k]!.equity - 1);
    };
    const expected = correlation(await returns(TREND), await returns(HOLD));
    expect(Math.abs(expected!)).toBeLessThan(0.95); // the case tells something
    expect(body.correlations[0][1]).toBeCloseTo(expected!, 9);
  });

  it('a rule that cannot be tested says why, does not stop the others and is out of the portfolio', async () => {
    const res = await post([UNKNOWN_NODE, HOLD, TOO_LONG]);
    expect(res.status).toBe(200);
    expect(res.body.rules[0]).toEqual({ metrics: null, error: expect.stringContaining('teleport') });
    expect(res.body.rules[2]).toEqual({ metrics: null, error: expect.stringContaining('200') }); // the number of candles
    expect(res.body.correlations).toEqual([[null, null, null], [null, expect.closeTo(1, 9), null], [null, null, null]]);
    expect(res.body.combined.equity).toEqual((await alone(HOLD)).equity);
  });

  it('gives each rule the figures it has with the first one, half of the capital each', async () => {
    const { body } = await post([HOLD, SHORT, TREND]);
    expect(body.withFirst[0]).toBeNull();
    for (const [k, other] of [SHORT, TREND].entries()) {
      const pair = (await post([HOLD, other])).body;
      expect(body.withFirst[k + 1]).toEqual(pair.combined.metrics);
      // two accounts side by side, never rebalanced: the returns average
      expect(body.withFirst[k + 1].totalReturnPct).toBeCloseTo((pair.rules[0].metrics.totalReturnPct + pair.rules[1].metrics.totalReturnPct) / 2, 6);
    }
  });

  it('a rule never in a position, or not tested, completes nothing: it would only halve the risk as cash does', async () => {
    expect((await post([HOLD, IDLE, UNKNOWN_NODE])).body.withFirst).toEqual([null, null, null]);
    expect((await post([IDLE, HOLD])).body.withFirst).toEqual([null, null]);
    expect((await post([UNKNOWN_NODE, HOLD, TREND])).body.withFirst).toEqual([null, null, null]);
  });

  it('has no portfolio when no rule could be tested', async () => {
    const res = await post([UNKNOWN_NODE, TOO_LONG]);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ combined: null, buyAndHold: null });
  });

  it('an unknown coin or a source that is down fails the whole request', async () => {
    expect((await post([HOLD, SHORT], { coin: 'NOPE' })).status).toBe(400);
    expect((await post([HOLD, SHORT], { coin: 'OFF' })).status).toBe(503);
  });

  it('answers 400 on a bad list of rules or a bad shared field, before asking for candles', async () => {
    const eleven = Array.from({ length: 11 }, (_, k) => rule(above(close, constant(k))));
    for (const rules of [undefined, HOLD, [HOLD], [HOLD, HOLD], [HOLD, 42], [HOLD, '{'], [HOLD, '42'], [HOLD, `${SHORT}\0`], eleven]) {
      const res = await post(rules);
      expect(res.status).toBe(400);
      expect(res.body.engineCode).toBe(-1);
    }
    for (const more of [{ feeBps: -1 }, { endTime: 0 }, { interval: '7m' }, { coin: '../x' }]) {
      expect((await post([HOLD, SHORT], more)).status).toBe(400);
    }
    expect(windows).toEqual([]);
  });

  it('takes ten rules, and refuses a body that is too large', async () => {
    const ten = Array.from({ length: 10 }, (_, k) => rule(above(close, constant(k))));
    const { status, body } = await post(ten);
    expect(status).toBe(200);
    expect(body.rules).toHaveLength(10);
    expect(body.correlations.map((row: unknown[]) => row.length)).toEqual(Array(10).fill(10));
    const heavy = (name: string): string => JSON.stringify({ ...JSON.parse(HOLD), name: name.repeat(60_000) });
    expect((await post([heavy('a'), heavy('b')])).status).toBe(413);
  });
});

describe('POST /api/backtest/rule/portfolio, rate limit', () => {
  it('has the limit of the comparisons, a quarter of the backtests', async () => {
    const app: INestApplication = await createTestApp({ ...testEnv, BACKTEST_RATE_LIMIT_PER_MIN: 8 }, CANDLES);
    const send = () => request(app.getHttpServer()).post('/api/backtest/rule/portfolio').send({ ...MARKET, rulesJson: [HOLD, SHORT] });
    expect([(await send()).status, (await send()).status, (await send()).status]).toEqual([200, 200, 429]);
    await app.close();
  });
});

describe('correlation', () => {
  it('matches values computed by hand', () => {
    // means 2 and 7/3: covariance 1, squares 2 and 14/3
    expect(correlation([1, 2, 3], [1, 4, 2])).toBeCloseTo(1 / Math.sqrt(2 * (14 / 3)), 12);
    expect(correlation([1, 2, 3], [6, 4, 2])).toBeCloseTo(-1, 12);
    expect(correlation([1, 2, 3], [5, 5, 5])).toBeNull();
  });
});
