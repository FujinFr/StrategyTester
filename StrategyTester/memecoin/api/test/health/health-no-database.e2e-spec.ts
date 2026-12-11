// GET /api/memecoin/health when no database answers. No Docker needed: the app must start anyway
// (the connection is lazy) and answer 503, in time.
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from '../utils/test-app';

const HEALTH_URL = '/api/memecoin/health';

describe('GET /api/memecoin/health when no database answers', () => {
  it('starts and answers 503 on a connection refused', async () => {
    const app: INestApplication = await createTestApp('mongodb://127.0.0.1:1/memecoin'); // nothing listens on port 1
    try {
      const res = await request(app.getHttpServer()).get(HEALTH_URL);
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ ok: false, db: 'down' });
    } finally {
      await app.close();
    }
  }, 15_000);

  it('answers 503 within the timeout when the database accepts the connection but never replies', async () => {
    const sockets = new Set<Socket>();
    const silent: Server = createServer((socket) => sockets.add(socket)); // accepts, never answers
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const port: number = (silent.address() as AddressInfo).port;
    const app: INestApplication = await createTestApp(`mongodb://127.0.0.1:${port}/memecoin`);
    try {
      const startedAt = Date.now();
      const res = await request(app.getHttpServer()).get(HEALTH_URL);
      expect(res.status).toBe(503);
      expect(Date.now() - startedAt).toBeLessThan(5000);
    } finally {
      await app.close(); // takes up to the 5 s server selection timeout: the driver is still trying to connect
      // after the close: the driver may have reopened sockets, and server.close() waits for every one
      sockets.forEach((socket) => socket.destroy());
      await new Promise<void>((resolve) => silent.close(() => resolve()));
    }
  }, 15_000);
});
