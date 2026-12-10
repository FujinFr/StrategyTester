// GET /health: 200 when the database answers, 503 when it does not (load balancers and
// orchestrators read the status code, not the body).
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Database } from '../../db/database.js';
import { HealthDownResponse, HealthUpResponse } from './health.dto.js';
import { HealthRepository } from './health.repository.js';
import { HealthService } from './health.service.js';

export const healthController: FastifyPluginAsyncZod<{ db: Database }> = async (app, { db }) => {
  const service = new HealthService(new HealthRepository(db), app.log);

  app.get('/health', { schema: { response: { 200: HealthUpResponse, 503: HealthDownResponse } } }, async (_request, reply) => {
    const status = await service.check();
    return reply.code(status.ok ? 200 : 503).send(status);
  });
};
