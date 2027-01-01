// HTTP contract of POST /api/backtest, through the real Nest pipeline (validation + filter).
// The market data repository is replaced by fixed candles: there is no real source yet.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { ICandle } from '../../src/market-data/interfaces/candle.interface';
import { MarketDataUnavailableError } from '../../src/market-data/errors/market-data.errors';
import type { IFundingRate } from '../../src/market-data/interfaces/funding.interface';
import { FundingRepository } from '../../src/market-data/repositories/funding.repository';
import { MarketDataRepository } from '../../src/market-data/repositories/market-data.repository';
import { testEnv } from '../utils/test-env';
import { MARKET, createTestApp } from '../utils/test-app';

const env = testEnv;
const ruleBody = {
  coin: 'BTC', initialCapital: 10000, feeBps: 10, beginTime: 0, endTime: 2e9,
  ruleJson: JSON.stringify({ version: 1, long: { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'const', value: 0 } } }),
};
const body = { ...MARKET, strategyId: 0, params: [10, 30] };

const fixedCandles: ICandle[] = Array.from({ length: 400 }, (_, k) => {
  const p = 100 + k + 5 * Math.sin(k / 10);
  return { time: 1577836800 + k * 86400, open: p, high: p, low: p, close: p, volume: 1000 };
});

describe('POST /api/backtest', () => {
  let app: INestApplication;
  beforeAll(async () => { app = await createTestApp(env, fixedCandles); });
  afterAll(async () => { await app?.close(); });

  it('answers 200 with metrics, equity and trades', async () => {
    const res = await request(app.getHttpServer()).post('/api/backtest').send(body);
    expect(res.status).toBe(200);
    expect(res.body.equity).toHaveLength(400);
    expect(res.body.metrics.numTrades).toBe(res.body.trades.length);
  });

  it.each([['/api/backtest', body], ['/api/backtest/rule', ruleBody]])('%s charges the slippage like a fee', async (path, sent) => {
    const totalReturnPct = async (costs: object): Promise<number> => {
      const res = await request(app.getHttpServer()).post(path).send({ ...sent, ...costs });
      expect(res.status).toBe(200);
      return res.body.metrics.totalReturnPct;
    };
    const without: number = await totalReturnPct({ feeBps: 10 });
    expect(await totalReturnPct({ feeBps: 10, slippageBps: 0 })).toBe(without);
    const slipped: number = await totalReturnPct({ feeBps: 10, slippageBps: 25 });
    expect(slipped).toBeLessThan(without);
    expect(slipped).toBe(await totalReturnPct({ feeBps: 35 }));
  });

  it('says what buying at the start and holding would have given: same candles, same fees', async () => {
    const res = await request(app.getHttpServer()).post('/api/backtest').send(body);
    const { metrics, equity } = res.body.buyAndHold;
    // bought at the open of the 2nd candle, sold at the last close, the fee paid on each
    const fee = body.feeBps / 10_000;
    const growth = (fixedCandles[399]?.close ?? NaN) / (fixedCandles[1]?.open ?? NaN);
    expect(equity).toHaveLength(400);
    expect(equity[0]).toEqual({ time: fixedCandles[0]?.time, equity: body.initialCapital });
    expect(equity[399].equity).toBeCloseTo(body.initialCapital * (growth * (1 - fee) - fee), 6);
    expect(metrics.totalReturnPct).toBeCloseTo((growth * (1 - fee) - fee - 1) * 100, 9);
    expect(metrics.numTrades).toBe(1);
  });

  it('charges the slippage to buying and holding too', async () => {
    const holding = async (costs: object): Promise<number> => {
      const res = await request(app.getHttpServer()).post('/api/backtest').send({ ...body, ...costs });
      return res.body.buyAndHold.metrics.totalReturnPct;
    };
    expect(await holding({ feeBps: 10, slippageBps: 25 })).toBe(await holding({ feeBps: 35 }));
    expect(await holding({ feeBps: 10, slippageBps: 25 })).toBeLessThan(await holding({ feeBps: 10 }));
  });

  describe('funding', () => {
    const fundedApp = (findRates: () => Promise<IFundingRate[]>): Promise<INestApplication> => (
      createTestApp(env, fixedCandles, [{ provide: FundingRepository, useValue: { findRates } }])
    );
    const report = async (funded: INestApplication, costs: object = {}) => {
      try {
        const res = await request(funded.getHttpServer()).post('/api/backtest').send({ ...body, ...costs });
        expect(res.status).toBe(200);
        return res.body;
      } finally {
        await funded.close();
      }
    };
    const DAY = 86_400;
    const everyEightHours = (rate: number): IFundingRate[] => fixedCandles.flatMap(({ time }) => [0, 1, 2].map((k) => ({ time: time + (k * DAY) / 3, rate })));

    it('counts it apart: the metrics stay those of the engine, holding pays on the rising price', async () => {
      const without = await report(await createTestApp(env, fixedCandles));
      const { funding, ...rest } = await report(await fundedApp(async () => everyEightHours(0.0001)));
      expect(rest).toEqual({ metrics: without.metrics, equity: without.equity, trades: without.trades, buyAndHold: without.buyAndHold });
      // bought at the open of the 2nd candle, held until the last one closes: 3 payments a day but the one of the entry
      const entry = fixedCandles[1]?.open ?? NaN;
      const held = (3 * fixedCandles.slice(1).reduce((sum, { open }) => sum + open, 0) - entry) / entry;
      expect(funding.error).toBeNull();
      expect(funding.buyAndHold.paid).toBeCloseTo(body.initialCapital * held * 0.0001, 6);
      expect(funding.buyAndHold.totalReturnPct).toBeCloseTo(rest.buyAndHold.metrics.totalReturnPct - held * 0.01, 6);
      expect(funding.strategy.totalReturnPct).toBeLessThan(rest.metrics.totalReturnPct);
    });

    it('a null rate changes nothing', async () => {
      const { funding, metrics } = await report(await fundedApp(async () => everyEightHours(0)));
      expect(funding.strategy).toEqual({ paid: 0, totalReturnPct: metrics.totalReturnPct });
    });

    it('says why it is not known, and still gives the report', async () => {
      const failed = await report(await fundedApp(async () => { throw new MarketDataUnavailableError('again in a minute'); }));
      expect(failed.funding).toEqual({ strategy: null, buyAndHold: null, error: 'again in a minute' });
      expect(failed.equity).toHaveLength(400);
      const { funding } = await report(await fundedApp(async () => everyEightHours(0.0001).slice(300)));
      expect(funding).toEqual({ strategy: null, buyAndHold: null, error: expect.stringMatching(/no funding history between 2020-01-01 and 2020-04-10/) });
    });
  });

  it('answers 400 with engineCode -1 on an invalid body', async () => {
    const res = await request(app.getHttpServer()).post('/api/backtest').send({ strategyId: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.engineCode).toBe(-1);
  });

  it('answers 400 with engineCode 1 on an impossible user value', async () => {
    // passes the DTO (bounds) but not the engine: SmaCrossover needs 2 params
    const res = await request(app.getHttpServer()).post('/api/backtest').send({ ...body, params: [10] });
    expect(res.status).toBe(400);
    expect(res.body.engineCode).toBe(1);
  });

  it('answers 400 with engineCode -1 on out-of-bounds values (DTO)', async () => {
    for (const bad of [{ params: [0, 30] }, { params: [10.5, 30] }, { feeBps: 1e308 }, { initialCapital: 0 },
      { strategyId: 1e20 }, { endTime: 0 }, { slippageBps: -1 }, { slippageBps: 1001 }]) {
      const res = await request(app.getHttpServer()).post('/api/backtest').send({ ...body, ...bad });
      expect(res.status).toBe(400);
      expect(res.body.engineCode).toBe(-1);
    }
  });

  it('passes the candle interval to the market data (default 1d), refuses an unknown one', async () => {
    const findCandles = jest.fn(async () => fixedCandles);
    const spied: INestApplication = await createTestApp(env, undefined, [{ provide: MarketDataRepository, useValue: { findCandles } }]);
    try {
      const server = spied.getHttpServer();
      expect((await request(server).post('/api/backtest').send(body)).status).toBe(200);
      expect((await request(server).post('/api/backtest/rule').send({ ...ruleBody, interval: '4h' })).status).toBe(200);
      expect(findCandles.mock.calls.map((c) => (c as unknown as [{ interval: string }])[0].interval)).toEqual(['1d', '4h']);
      const bad = await request(server).post('/api/backtest').send({ ...body, interval: '1m' });
      expect(bad.status).toBe(400);
      expect(bad.body.engineCode).toBe(-1);
    } finally {
      await spied.close();
    }
  });

  it('answers 500 with engineCode 2 on an unknown strategy', async () => {
    const res = await request(app.getHttpServer()).post('/api/backtest').send({ ...body, strategyId: 9 });
    expect(res.status).toBe(500);
    expect(res.body.engineCode).toBe(2);
  });

  it('answers 503 when Hyperliquid is unreachable', async () => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    const real = await createTestApp(env);
    try {
      const res = await request(real.getHttpServer()).post('/api/backtest').send(body);
      expect(res.status).toBe(503);
    } finally {
      jest.restoreAllMocks();
      await real.close();
    }
  });

  it('answers 400 (engineCode -1) on a coin Hyperliquid does not list', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, status: 200, json: async () => ({ universe: [{ name: 'BTC' }] }) } as Response);
    const real = await createTestApp(env);
    try {
      const res = await request(real.getHttpServer()).post('/api/backtest').send({ ...body, coin: 'NOPE' });
      expect(res.status).toBe(400);
      expect(res.body.engineCode).toBe(-1);
      expect(res.body.detail).toContain('NOPE');
    } finally {
      jest.restoreAllMocks();
      await real.close();
    }
  });
});
