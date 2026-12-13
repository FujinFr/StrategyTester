// HTTP contract of POST /api/backtest, through the real Nest pipeline (validation + filter).
// The market data repository is replaced by fixed candles: there is no real source yet.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { ENV } from '../../src/config/config.constants';
import { configureApp } from '../../src/app.setup';
import type { ICandle } from '../../src/market-data/interfaces/candle.interface';
import { MarketDataRepository } from '../../src/market-data/repositories/market-data.repository';
import { testEnv } from '../utils/test-env';

const env = testEnv;
const ruleBody = {
  coin: 'BTC', initialCapital: 10000, feeBps: 10, beginTime: 0, endTime: 2e9,
  ruleJson: JSON.stringify({ version: 1, long: { type: 'gt', left: { type: 'field', name: 'close' }, right: { type: 'const', value: 0 } } }),
};
const body = { coin: 'BTC', strategyId: 0, params: [10, 30], initialCapital: 10000, feeBps: 10, beginTime: 0, endTime: 2e9 };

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

describe('POST /api/backtest', () => {
  let app: INestApplication;
  beforeAll(async () => { app = await createApp(fixedCandles); });
  afterAll(async () => { await app.close(); });

  it('answers 200 with metrics, equity and trades', async () => {
    const res = await request(app.getHttpServer()).post('/api/backtest').send(body);
    expect(res.status).toBe(200);
    expect(res.body.equity).toHaveLength(400);
    expect(res.body.metrics.numTrades).toBe(res.body.trades.length);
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
      { strategyId: 1e20 }, { endTime: 0 }]) {
      const res = await request(app.getHttpServer()).post('/api/backtest').send({ ...body, ...bad });
      expect(res.status).toBe(400);
      expect(res.body.engineCode).toBe(-1);
    }
  });

  it('passes the candle interval to the market data (default 1d), refuses an unknown one', async () => {
    const findCandles = jest.fn(async () => fixedCandles);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ENV).useValue(env)
      .overrideProvider(MarketDataRepository).useValue({ findCandles }).compile();
    const spied = moduleRef.createNestApplication({ logger: false });
    configureApp(spied);
    await spied.init();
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
    const real = await createApp();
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
    const real = await createApp();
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
