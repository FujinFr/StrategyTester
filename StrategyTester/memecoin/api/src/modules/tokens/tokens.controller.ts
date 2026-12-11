// GET /tokens, /tokens/:mint, /tokens/:mint/history, /opportunities (spec §14).
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Connection } from 'mongoose';
import { ListTokensQuery, MintParams } from './tokens.dto.js';
import { TokensRepository } from './tokens.repository.js';
import { TokensService } from './tokens.service.js';

export const tokensController: FastifyPluginAsyncZod<{ connection: Connection }> = async (app, { connection }) => {
  const service = new TokensService(new TokensRepository(connection));
  void [app, service, ListTokensQuery, MintParams];
  throw new Error('TODO routes');
};
