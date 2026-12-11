import { DynamicModule, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { type Env, validateEnv } from './config/env';
import { ONE_MINUTE_MS } from './common/interfaces/throttle.constants';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './modules/health/health.module';
import { PaperModule } from './modules/paper/paper.module';
import { TokensModule } from './modules/tokens/tokens.module';
import { TweetsModule } from './modules/tweets/tweets.module';
import { WalletsModule } from './modules/wallets/wallets.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';

/**
 * Root module. Domains (all routes live under /api/memecoin, see app.setup.ts):
 *   database/  the Mongoose connection (never blocks the start) and the index sync
 *   health     GET /health — the only domain with routes so far
 *   tokens · wallets · tweets · webhooks · paper — skeletons: services throw 'TODO', controllers have no route yet
 * Every route: helmet headers (app.setup.ts) + a per-IP rate limit (ThrottlerGuard).
 * `forRoot` is a function, not a static decorator: the env is read and validated when the app is built,
 * so a test can set process.env first.
 */
@Module({})
export class AppModule {
  static forRoot(): DynamicModule {
    return {
      module: AppModule,
      imports: [
        // jest sets NODE_ENV=test: a developer's .env must not leak into the tests
        ConfigModule.forRoot({ isGlobal: true, validate: validateEnv, ignoreEnvFile: process.env.NODE_ENV === 'test' }),
        // one global limit per IP, in-memory counters (one API instance today). No "heavy" limit: no CPU-bound route here.
        ThrottlerModule.forRootAsync({
          inject: [ConfigService],
          useFactory: (config: ConfigService<Env, true>) => [
            { ttl: ONE_MINUTE_MS, limit: config.get('RATE_LIMIT_PER_MIN', { infer: true }) },
          ],
        }),
        DatabaseModule,
        HealthModule,
        TokensModule,
        WalletsModule,
        TweetsModule,
        WebhooksModule,
        PaperModule,
      ],
      providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
    };
  }
}
