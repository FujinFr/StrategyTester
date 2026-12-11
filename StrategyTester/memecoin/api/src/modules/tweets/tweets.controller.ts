// POST /tweets/verify (admin, before buying), GET /tokens/:mint/tweet-verifications.
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Connection } from 'mongoose';
import { VerifyTweetBody } from './tweets.dto.js';
import { TweetsRepository } from './tweets.repository.js';
import { TweetsService } from './tweets.service.js';

export const tweetsController: FastifyPluginAsyncZod<{ connection: Connection }> = async (app, { connection }) => {
  const service = new TweetsService(new TweetsRepository(connection));
  void [app, service, VerifyTweetBody];
  throw new Error('TODO routes');
};
