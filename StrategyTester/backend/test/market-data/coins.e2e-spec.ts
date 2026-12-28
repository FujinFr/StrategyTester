// GET /api/market-data/coins, with Hyperliquid mocked at the network.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { MarketDataRepository } from '../../src/market-data/repositories/market-data.repository';
import { createTestApp } from '../utils/test-app';
import { testEnv } from '../utils/test-env';

const perps = (volumes: Record<string, string>, delisted: string[] = []) => [
  { universe: Object.keys(volumes).map((name) => ({ name, isDelisted: delisted.includes(name) || undefined })) },
  Object.values(volumes).map((dayNtlVlm) => ({ dayNtlVlm })),
];

describe('GET /api/market-data/coins', () => {
  let app: INestApplication;
  let fetchSpy: jest.SpyInstance;

  beforeEach(async () => {
    app = await createTestApp(testEnv, undefined, [{ provide: MarketDataRepository, useValue: new MarketDataRepository(testEnv) }]);
    fetchSpy = jest.spyOn(global, 'fetch');
  });
  afterEach(async () => { jest.restoreAllMocks(); await app?.close(); });

  const answer = (body: unknown) => fetchSpy.mockResolvedValueOnce({ ok: true, status: 200, json: async () => body });
  const get = () => request(app.getHttpServer()).get('/api/market-data/coins');

  it('lists the coins most traded first (as numbers, not as text), without the delisted ones', async () => {
    answer(perps({ SOL: '900.5', BTC: '10000', OLD: '50000', ODD: 'n/a' }, ['OLD']));
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      { coin: 'BTC', dayVolumeUsd: 10000 }, { coin: 'SOL', dayVolumeUsd: 900.5 }, { coin: 'ODD', dayVolumeUsd: 0 },
    ]);
  });

  it('asks Hyperliquid once for several visitors, and again after a few minutes', async () => {
    answer(perps({ BTC: '1' }));
    await get();
    await get();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const later: number = Date.now() + 5 * 60_000;
    jest.spyOn(Date, 'now').mockReturnValue(later);
    answer(perps({ ETH: '1' }));
    expect((await get()).body).toEqual([{ coin: 'ETH', dayVolumeUsd: 1 }]);
  });

  it('answers 503 when Hyperliquid is down, and does not keep the failure', async () => {
    fetchSpy.mockResolvedValueOnce({ ok: false, status: 500, text: async () => 'null' });
    expect((await get()).status).toBe(503);
    answer(perps({ BTC: '1' }));
    expect((await get()).status).toBe(200);
  });
});
