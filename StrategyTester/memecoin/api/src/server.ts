// Builds the Fastify app: compilers, plugins, then one register() per module.
// Kept separate from main.ts so tests can build the app without listening (app.inject()).
// Doc: https://fastify.dev/docs/latest/Guides/Testing/
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Env } from './config/env.js';
import { createConnection } from './db/connection.js';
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

  const connection = createConnection(env.MONGODB_URI, app.log);
  app.addHook('onClose', async () => {
    await connection.close(true); // force: do not wait for a connection attempt to a silent server
  });

  // Prefix nginx routes to this service. Only health exists so far; the plugins and the other
  // controllers are still stubs (they throw when called), so they are not registered yet.
  await app.register(healthController, { prefix: '/api/memecoin', connection });

  // TODO register in this order: securityPlugin, adminAuthPlugin, then every other controller
  // under the same prefix, passing { connection, env }.
  void [securityPlugin, adminAuthPlugin, tokensController, walletsController,
    tweetsController, heliusWebhookController, paperController];
  return app;
}
