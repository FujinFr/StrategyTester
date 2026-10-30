// POST /webhooks/helius: secret header checked in constant time (401), Zod body (400),
// body size limit + dedicated rate limit on the route.
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Database } from '../../db/database.js';
import { safeEqual } from '../../utils/timing-safe.js';
import { HeliusWebhookBody } from './helius.dto.js';
import { HeliusWebhookService } from './helius.service.js';
import { JobsRepository } from './jobs.repository.js';

export const heliusWebhookController: FastifyPluginAsyncZod<{ db: Database; secret: string }> = async (app, { db, secret }) => {
  const service = new HeliusWebhookService(new JobsRepository(db));
  void [app, service, secret, safeEqual, HeliusWebhookBody];
  throw new Error('TODO route');
};
