// HTTP contract of POST /api/backtest/dca, through the real Nest pipeline, on fixed candles.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { ICandle } from '../../src/market-data/interfaces/candle.interface';
import type { IFundingRate } from '../../src/market-data/interfaces/funding.interface';
import { FundingRepository } from '../../src/market-data/repositories/funding.repository';
import { testEnv } from '../utils/test-env';
import { MARKET, createTestApp } from '../utils/test-app';

const DAY = 86_400;
const START = 1577836800;
// falls from 200 to 101, then rises back to 200: buying all along pays less than buying at once
const candles: ICandle[] = Array.from({ length: 200 }, (_, k) => {
  const p = k < 100 ? 200 - k : k + 1;
  return { time: START + k * DAY, open: p, high: p, low: p, close: p, volume: 1 };
});
const { coin, beginTime, endTime } = MARKET;
const body = { coin, beginTime, endTime, feeBps: 0, amount: 100, everyDays: 7 };

describe('POST /api/backtest/dca', () => {
  let app: INestApplication;
  const post = (sent: object) => request(app.getHttpServer()).post('/api/backtest/dca').send(sent);
  beforeAll(async () => { app = await createTestApp(testEnv, candles); });
  afterAll(async () => { await app?.close(); });

  it('gives the plan next to the same total put in at once', async () => {
    const res = await post(body);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ purchases: 29, invested: 2900 });
    expect(res.body.curve).toHaveLength(200);
    expect(res.body.curve[199]).toEqual({ time: START + 199 * DAY, invested: 2900, value: res.body.plan.finalValue });
    expect(res.body.lumpSum).toMatchObject({ finalValue: 2900, totalReturnPct: 0, averagePrice: 200 });
    expect(res.body.lumpSum.annualReturnPct).toBeCloseTo(0, 9);
    expect(res.body.plan.averagePrice).toBeLessThan(200);
    expect(res.body.plan.totalReturnPct).toBeGreaterThan(0);
  });

  it('refuses a candle without a price, as the engine does', async () => {
    const broken = await createTestApp(testEnv, candles.map((candle, k) => (k === 7 ? { ...candle, open: 0 } : candle)));
    const res = await request(broken.getHttpServer()).post('/api/backtest/dca').send(body);
    await broken.close();
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ engineCode: 1, detail: expect.stringContaining('candle 7') });
  });

  it('charges the slippage like a fee', async () => {
    const finalValue = async (costs: object): Promise<number> => (await post({ ...body, ...costs })).body.plan.finalValue;
    expect(await finalValue({ feeBps: 10, slippageBps: 25 })).toBe(await finalValue({ feeBps: 35 }));
    expect(await finalValue({ feeBps: 35 })).toBeLessThan(await finalValue({}));
  });

  it('counts the funding apart, or says why it is not known', async () => {
    expect((await post(body)).body.funding).toMatchObject({ strategy: null, buyAndHold: null, error: expect.stringContaining('no funding history') });
    const rates: IFundingRate[] = Array.from({ length: 200 * 24 }, (_, k) => ({ time: START + k * 3600, rate: 0.0001 }));
    const funded = await createTestApp(testEnv, candles, [{ provide: FundingRepository, useValue: { findRates: async () => rates } }]);
    try {
      const res = await request(funded.getHttpServer()).post('/api/backtest/dca').send(body);
      const { strategy, buyAndHold, error } = res.body.funding;
      expect(error).toBeNull();
      expect(buyAndHold.paid).toBeGreaterThan(strategy.paid); // held in full from the first day
      expect(strategy.paid).toBeGreaterThan(0);
      expect(strategy.totalReturnPct).toBeCloseTo(res.body.plan.totalReturnPct - (100 * strategy.paid) / 2900, 9);
    } finally {
      await funded.close();
    }
  });

  it.each([
    ['no amount', { amount: 0 }], ['a fraction of a day', { everyDays: 1.5 }], ['no gap', { everyDays: 0 }], ['more than a year', { everyDays: 366 }],
    ['dates the wrong way round', { beginTime: 10, endTime: 5 }],
  ])('answers 400 on %s', async (_, wrong) => {
    const res = await post({ ...body, ...wrong });
    expect(res.status).toBe(400);
    expect(res.body.engineCode).toBe(-1);
  });
});
