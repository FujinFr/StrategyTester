// GET /portfolio, /positions, /performance · POST /paper-trading/start|stop (admin).
// Live updates later: @fastify/sse (https://github.com/fastify/sse) + EventSource on the front.
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Database } from '../../db/database.js';
import { PaperRepository } from './paper.repository.js';
import { PaperService } from './paper.service.js';

export const paperController: FastifyPluginAsyncZod<{ db: Database }> = async (app, { db }) => {
  const repository = new PaperRepository(db);
  const service = new PaperService(repository);
  void [app, service];
  throw new Error('TODO routes');
};
