import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { configModuleOptions } from './config/config.options';
import { throttlerOptions } from './config/throttler.config';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './modules/health/health.module';
import { MarketModule } from './modules/market/market.module';
import { PaperModule } from './modules/paper/paper.module';
import { SessionGuard } from './modules/session/guards/session.guard';
import { SessionModule } from './modules/session/session.module';
import { TokensModule } from './modules/tokens/tokens.module';
import { TweetsModule } from './modules/tweets/tweets.module';
import { WalletsModule } from './modules/wallets/wallets.module';
import { WebhooksModule } from './modules/webhooks/webhooks.module';

/**
 * Root module. Domains (all routes live under /api/memecoin, see app.setup.ts):
 *   database/  the Mongoose connection (never blocks the start) and the index sync
 *   health · tokens · paper   routes: /health, /tokens…, /opportunities, /positions, /portfolio (read side)
 *   wallets      routes: /watched-wallets (POST and DELETE need the admin token)
 *   webhooks     route: POST /webhooks/helius (secret header) → the `jobs` queue
 *   tweets       routes: POST /tweets/verify (stricter limit), /tweets/verifications/:id, /tokens/:mint/tweet-verifications
 *   market       route: GET /market/hype
 *   session      SessionGuard: every route needs a signed-in user, except @WithoutSession() ones
 * Every route: helmet headers (app.setup.ts) + a per-IP rate limit (ThrottlerGuard).
 * The env is read and validated when this file is imported (config/config.options.ts): a test sets process.env before loading it.
 */
@Module({
  imports: [
    ConfigModule.forRoot(configModuleOptions),
    ThrottlerModule.forRootAsync({ inject: [ConfigService], useFactory: throttlerOptions }),
    DatabaseModule,
    HealthModule,
    TokensModule,
    WalletsModule,
    TweetsModule,
    WebhooksModule,
    PaperModule,
    MarketModule,
    SessionModule,
  ],
  // in this order: a flood is stopped before it reaches the accounts service
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_GUARD, useClass: SessionGuard }],
})
export class AppModule {}
