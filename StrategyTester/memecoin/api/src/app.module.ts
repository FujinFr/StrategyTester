import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnv } from './config/env';
import { throttlerOptions } from './config/throttler.config';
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
 *   health · tokens · paper   routes: /health, /tokens…, /positions, /portfolio (read side)
 *   wallets · tweets · webhooks — skeletons: services throw 'TODO', controllers have no route yet
 * Every route: helmet headers (app.setup.ts) + a per-IP rate limit (ThrottlerGuard).
 * The env is read and validated when this file is imported: a test sets process.env before loading it.
 */
@Module({
  imports: [
    // jest sets NODE_ENV=test: a developer's .env must not leak into the tests
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv, ignoreEnvFile: process.env.NODE_ENV === 'test' }),
    ThrottlerModule.forRootAsync({ inject: [ConfigService], useFactory: throttlerOptions }),
    DatabaseModule,
    HealthModule,
    TokensModule,
    WalletsModule,
    TweetsModule,
    WebhooksModule,
    PaperModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
