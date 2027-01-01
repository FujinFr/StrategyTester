import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { BacktestModule } from './backtest/backtest.module';
import { ConfigModule } from './config/config.module';
import { ENV } from './config/config.constants';
import { throttlerOptions } from './config/throttler.config';
import { DatabaseModule } from './database/database.module';
import { SessionGuard } from './session/guards/session.guard';
import { SessionModule } from './session/session.module';
import { StrategyModule } from './strategy/strategy.module';

/**
 * Root module, declarative only. The validated env comes from the global ConfigModule.
 * Domains:
 *   database/     optional MongoDB: funding history and hourly open interest
 *   engine/       the C++ engine behind koffi (no HTTP surface of its own)
 *   market-data/  candles: source → domain Candle → flat C ABI layout
 *   integrations/ one file = one external API call (hyperliquid/POST/info/…)
 *   backtest/     POST /api/backtest — orchestrates market-data + engine
 *   strategy/     POST /api/strategy/parse — text → local AI → schema-validated rule (Voie B)
 *   session/      SessionGuard: every route needs a signed-in user (the accounts service tells)
 * Every route: helmet headers (app.setup.ts) + per-IP rate limit; @HeavyRoute() adds a stricter one
 * (in-memory store: per-process counters, one backend instance today).
 */
@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    ThrottlerModule.forRootAsync({ inject: [ENV], useFactory: throttlerOptions }),
    BacktestModule,
    StrategyModule,
    SessionModule,
  ],
  // in this order: a flood is stopped before it reaches the accounts service
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }, { provide: APP_GUARD, useClass: SessionGuard }],
})
export class AppModule {}
