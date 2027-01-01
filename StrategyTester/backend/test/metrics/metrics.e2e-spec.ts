// The metrics of the real pipeline, and the server that hands them to Prometheus.
import { Logger, type INestApplication } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { AddressInfo } from 'node:net';
import { EventEmitter, once } from 'node:events';
import type { Server } from 'node:http';
import request from 'supertest';
import { loadEnv } from '../../src/config/env';
import { timedFetch } from '../../src/integrations/common/timed-fetch';
import { httpMetrics } from '../../src/metrics/http-metrics.middleware';
import { registry } from '../../src/metrics/metrics';
import { startMetricsServer } from '../../src/metrics/metrics.server';
import { MARKET, createTestApp } from '../utils/test-app';
import { testEnv } from '../utils/test-env';

const candles = Array.from({ length: 100 }, (_, k) => {
  const p = 100 + k;
  return { time: 1577836800 + k * 86400, open: p, high: p, low: p, close: p, volume: 1000 };
});

describe('metrics', () => {
  let app: INestApplication;
  let server: Server;
  let url: string;

  beforeAll(async () => {
    app = await createTestApp(testEnv, candles);
    server = startMetricsServer(0, '127.0.0.1');
    await once(server, 'listening');
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  beforeEach(() => registry.resetMetrics());
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => {
    server?.close();
    await app?.close();
  });

  const scrape = async () => (await request(url).get('/metrics')).text;

  it('times the requests by route template, and the engine', async () => {
    const api = app.getHttpServer();
    expect((await request(api).post('/api/backtest').send({ ...MARKET, strategyId: 0, params: [10, 30] })).status).toBe(200);
    expect((await request(api).post('/api/backtest').send({})).status).toBe(400);
    await request(api).get('/api/who/knows?id=1');
    const text = await scrape();
    expect(text).toContain('http_request_duration_seconds_count{method="POST",route="/api/backtest",status="200"} 1');
    expect(text).toContain('http_request_duration_seconds_count{method="POST",route="/api/backtest",status="400"} 1');
    expect(text).toContain('http_request_duration_seconds_count{method="GET",route="unmatched",status="404"} 1');
    expect(text).not.toContain('knows');
    expect(text).toContain('engine_run_duration_seconds_count{function="run_backtest",outcome="ok"} 1');
    expect(text).toContain('nodejs_eventloop_lag_seconds');
  });

  it('a request the engine refuses is no failure of the engine', async () => {
    const res = await request(app.getHttpServer()).post('/api/backtest').send({ ...MARKET, strategyId: 0, params: [10] });
    expect(res.status).toBe(400);
    await request(app.getHttpServer()).post('/api/backtest').send({ ...MARKET, strategyId: 99, params: [10, 30] });
    const text = await scrape();
    expect(text).toContain('engine_run_duration_seconds_count{function="run_backtest",outcome="rejected"} 1');
    expect(text).toContain('engine_run_duration_seconds_count{function="run_backtest",outcome="error"} 1');
  });

  it('a caller that leaves before the answer is counted apart', () => {
    const response = Object.assign(new EventEmitter(), { writableFinished: false, statusCode: 200 });
    httpMetrics({ method: 'GET', route: { path: '/api/slow' } } as unknown as Request, response as unknown as Response, () => undefined);
    response.emit('close');
    return expect(scrape()).resolves.toContain('http_request_duration_seconds_count{method="GET",route="/api/slow",status="aborted"} 1');
  });

  it('a port already taken does not stop the service', async () => {
    const logged = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const second = startMetricsServer((server.address() as AddressInfo).port, '127.0.0.1');
    await once(second, 'error');
    expect(logged).toHaveBeenCalledWith(expect.stringContaining('EADDRINUSE'));
  });

  it('times the calls to the other services, their failures too', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch');
    fetchMock.mockResolvedValueOnce(new globalThis.Response('{}')).mockResolvedValueOnce(new globalThis.Response('', { status: 500 })).mockRejectedValueOnce(new Error('down'));
    await timedFetch('https://hl.test/info', {});
    await timedFetch('https://hl.test/info', {});
    await expect(timedFetch('https://hl.test/info', {})).rejects.toThrow('down');
    fetchMock.mockRestore();
    const text = await scrape();
    expect(text).toContain('outgoing_request_duration_seconds_count{host="hl.test",outcome="ok"} 1');
    expect(text).toContain('outgoing_request_duration_seconds_count{host="hl.test",outcome="error"} 2');
  });

  it('is served on its own port only', async () => {
    expect((await request(app.getHttpServer()).get('/metrics')).status).toBe(404);
    expect((await request(app.getHttpServer()).get('/api/metrics')).status).toBe(404);
    expect((await request(url).get('/')).status).toBe(404);
    expect((await request(url).post('/metrics')).status).toBe(404);
  });

  it('is off without a port, and refuses a wrong one', () => {
    const source = { ENGINE_LIB_PATH: 'x', HYPERLIQUID_INFO_URL: 'https://a.test', OLLAMA_URL: 'http://a.test', OLLAMA_MODEL: 'm', RULE_SCHEMA_PATH: 'x' };
    expect(loadEnv(source).METRICS_PORT).toBeUndefined();
    expect(loadEnv({ ...source, METRICS_PORT: '' }).METRICS_PORT).toBeUndefined();
    expect(loadEnv({ ...source, METRICS_PORT: '9464' }).METRICS_PORT).toBe(9464);
    expect(() => loadEnv({ ...source, METRICS_PORT: '0' })).toThrow();
  });
});
