// GET /tokens, /tokens/:mint, /tokens/:mint/history, /opportunities (spec §14).
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Database } from '../../db/database.js';
import { ListTokensQuery, MintParams } from './tokens.dto.js';
import { TokensRepository } from './tokens.repository.js';
import { TokensService } from './tokens.service.js';

export const tokensController: FastifyPluginAsyncZod<{ db: Database }> = async (app, { db }) => {
  const service = new TokensService(new TokensRepository(db));
  void [app, service, ListTokensQuery, MintParams];
  throw new Error('TODO routes');
};
