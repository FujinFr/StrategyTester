import { DynamicModule, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env';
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
        DatabaseModule,
        HealthModule,
        TokensModule,
        WalletsModule,
        TweetsModule,
        WebhooksModule,
        PaperModule,
      ],
    };
  }
}
