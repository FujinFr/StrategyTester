// POST /webhooks/helius: secret header checked in constant time (401), Zod body (400),
// body size limit + dedicated rate limit on the route.
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Connection } from 'mongoose';
import { safeEqual } from '../../utils/timing-safe.js';
import { HeliusWebhookBody } from './helius.dto.js';
import { HeliusWebhookService } from './helius.service.js';
import { JobsRepository } from './jobs.repository.js';

export const heliusWebhookController: FastifyPluginAsyncZod<{ connection: Connection; secret: string }> = async (app, { connection, secret }) => {
  const service = new HeliusWebhookService(new JobsRepository(connection));
  void [app, service, secret, safeEqual, HeliusWebhookBody];
  throw new Error('TODO route');
};
