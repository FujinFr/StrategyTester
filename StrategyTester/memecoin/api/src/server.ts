// Builds the Fastify app: compilers, plugins, then one register() per module.
// Kept separate from main.ts so tests can build the app without listening (app.inject()).
// Doc: https://fastify.dev/docs/latest/Guides/Testing/
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Env } from './config/env.js';
import { createDatabase } from './db/database.js';
import { securityPlugin } from './plugins/security.js';
import { adminAuthPlugin } from './plugins/admin-auth.js';
import { healthController } from './modules/health/health.controller.js';
import { tokensController } from './modules/tokens/tokens.controller.js';
import { walletsController } from './modules/wallets/wallets.controller.js';
import { tweetsController } from './modules/tweets/tweets.controller.js';
import { heliusWebhookController } from './modules/webhooks/helius.controller.js';
import { paperController } from './modules/paper/paper.controller.js';

export async function buildServer(env: Env): Promise<FastifyInstance> {
  const app = Fastify({ logger: { level: env.LOG_LEVEL } }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  const db = createDatabase(env.DATABASE_URL);
  app.addHook('onClose', async () => db.destroy());

  // TODO register in this order: securityPlugin, adminAuthPlugin, then every controller
  // under the /api/memecoin prefix (nginx routes that prefix here), passing { db, env }.
  void [securityPlugin, adminAuthPlugin, healthController, tokensController, walletsController,
    tweetsController, heliusWebhookController, paperController];
  throw new Error('TODO buildServer');
}
