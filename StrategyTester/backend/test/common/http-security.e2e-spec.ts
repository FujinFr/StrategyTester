// HTTP hardening: helmet headers on every answer, and a per-IP rate limit on the backtests
// (a backtest or an AI parse is CPU-bound: without a limit one client can saturate the machine).
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { ENV } from '../../src/config/config.constants';
import { configureApp } from '../../src/app.setup';
import { MarketDataRepository } from '../../src/market-data/repositories/market-data.repository';
import { StrategyParseService } from '../../src/strategy/services/strategy-parse.service';
import { testEnv } from '../utils/test-env';

const env = { ...testEnv, RATE_LIMIT_PER_MIN: 100, BACKTEST_RATE_LIMIT_PER_MIN: 2 };
const body = { coin: 'BTC', strategyId: 0, params: [10, 30], initialCapital: 10000, feeBps: 10, beginTime: 0, endTime: 2e9 };
const candles = Array.from({ length: 100 }, (_, k) => {
  const p = 100 + k;
  return { time: 1577836800 + k * 86400, open: p, high: p, low: p, close: p, volume: 1000 };
});

describe('HTTP security', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ENV).useValue(env)
      .overrideProvider(MarketDataRepository).useValue({ findCandles: async () => candles })
      .overrideProvider(StrategyParseService).useValue({ parse: async () => ({}) })
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });
  afterAll(async () => { await app.close(); });

  it('helmet headers are set, the framework is not advertised', async () => {
    const res = await request(app.getHttpServer()).post('/api/backtest').send({});
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('backtests beyond the per-minute limit → 429 problem details, with Retry-After', async () => {
    const server = app.getHttpServer();
    // the helmet test above already spent one call of this IP's backtest budget (2/min)
    expect((await request(server).post('/api/backtest').send(body)).status).toBe(200);
    const res = await request(server).post('/api/backtest/rule').send(body);
    expect(res.status).toBe(429);
    expect(res.body.engineCode).toBe(-1);
    expect(res.headers['retry-after']).toBeDefined();
  });

  it('AI parsing shares the heavy budget: once the backtests spent it → 429, Ollama never called', async () => {
    const res = await request(app.getHttpServer()).post('/api/strategy/parse').send({ text: 'buy when SMA 10 crosses SMA 30' });
    expect(res.status).toBe(429);
    expect(res.body.engineCode).toBe(-1);
  });
});
