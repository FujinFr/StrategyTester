// `app.decorate('requireAdmin', preHandler)`: Bearer ADMIN_API_TOKEN, compared with
// utils/timing-safe.ts. Protected routes add `{ preHandler: app.requireAdmin }`.
import type { FastifyInstance } from 'fastify';
import { safeEqual } from '../utils/timing-safe.js';

export async function adminAuthPlugin(app: FastifyInstance, token: string): Promise<void> {
  void [app, token, safeEqual];
  throw new Error('TODO adminAuthPlugin');
}
