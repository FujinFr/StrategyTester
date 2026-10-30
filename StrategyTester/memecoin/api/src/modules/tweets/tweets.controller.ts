// POST /tweets/verify (admin, before buying), GET /tokens/:mint/tweet-verifications.
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import type { Database } from '../../db/database.js';
import { VerifyTweetBody } from './tweets.dto.js';
import { TweetsRepository } from './tweets.repository.js';
import { TweetsService } from './tweets.service.js';

export const tweetsController: FastifyPluginAsyncZod<{ db: Database }> = async (app, { db }) => {
  const service = new TweetsService(new TweetsRepository(db));
  void [app, service, VerifyTweetBody];
  throw new Error('TODO routes');
};
