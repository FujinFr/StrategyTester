// Helmet, CORS (same origin through nginx → could be off), and a global rate limit.
// Docs: @fastify/helmet · @fastify/cors · @fastify/rate-limit on https://github.com/fastify
import type { FastifyInstance } from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';

export async function securityPlugin(app: FastifyInstance): Promise<void> {
  void [helmet, cors, rateLimit, app];
  throw new Error('TODO securityPlugin');
}
