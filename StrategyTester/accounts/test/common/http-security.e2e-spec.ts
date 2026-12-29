// HTTP hardening: helmet headers on every answer, and a per-IP rate limit answered as problem details
// with the standard Retry-After. No Docker: the database is unreachable on purpose (the app starts anyway).
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from '../utils/test-app';

const HEALTH_URL = '/api/accounts/health';

describe('HTTP security', () => {
  let app: INestApplication;
  beforeAll(async () => {
    ({ app } = await createTestApp('mongodb://127.0.0.1:1/accounts', { RATE_LIMIT_PER_MIN: '2' }));
  });
  afterAll(async () => { await app.close(); });

  it('sets the helmet headers and does not advertise the framework', async () => {
    const res = await request(app.getHttpServer()).get('/api/accounts/nope'); // 404: headers do not depend on the route
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('refuses an oversized body, and one of unknown size, on the sign-in routes', async () => {
    const url = '/api/accounts/auth/sign-in/email';
    const big = await request(app.getHttpServer()).post(url).send({ email: 'a'.repeat(20_000) });
    expect(big.status).toBe(413);
    const streamed = request(app.getHttpServer()).post(url).set('Content-Type', 'application/json');
    streamed.write('{}'); // written piece by piece: sent chunked, without a Content-Length
    const chunked = await streamed;
    expect(chunked.status).toBe(411);
  });

  // the limit is per IP and per minute; a 404 never reaches the guard, so it does not count
  it('answers 429 problem details with Retry-After beyond RATE_LIMIT_PER_MIN', async () => {
    const server = app.getHttpServer();
    for (let k = 0; k < 2; k++) {
      expect((await request(server).get(HEALTH_URL)).status).toBe(503); // allowed (no database, hence 503)
    }
    const res = await request(server).get(HEALTH_URL);
    expect(res.status).toBe(429);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toMatchObject({ type: 'about:blank', title: 'Too Many Requests', status: 429, instance: HEALTH_URL });
    const retryAfter = Number(res.headers['retry-after']);
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(60);
  });
});
