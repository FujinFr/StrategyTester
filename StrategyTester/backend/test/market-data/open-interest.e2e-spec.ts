// GET /api/market-data/open-interest, without a database then with one that does not answer. The reading itself is
// tested on a real MongoDB in test/database.
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { MarketDatabase } from '../../src/database/services/market-database.service';
import { createTestApp } from '../utils/test-app';
import { testEnv } from '../utils/test-env';

describe('GET /api/market-data/open-interest', () => {
  let app: INestApplication;
  afterEach(async () => { await app?.close(); });
  const get = (query: string) => request(app.getHttpServer()).get(`/api/market-data/open-interest${query}`);

  it('says that nothing is recorded without a database', async () => {
    app = await createTestApp(testEnv);
    const res = await get('?coin=BTC');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ isRecording: false, points: [] });
  });

  it.each(['', '?coin=', '?coin=a%20b', '?coin=BTC&coin=ETH'])('refuses %p', async (query) => {
    app = await createTestApp(testEnv);
    expect((await get(query)).status).toBe(400);
  });

  it('answers 503 while the database is down, rather than an empty history', async () => {
    const down = { isConfigured: true, isReady: false, model: () => ({}), connect: async () => false };
    app = await createTestApp(testEnv, [], [{ provide: MarketDatabase, useValue: down }]);
    expect((await get('?coin=BTC')).status).toBe(503);
  });
});
