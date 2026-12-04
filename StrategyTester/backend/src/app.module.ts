import { DynamicModule, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { BacktestModule } from './backtest/backtest.module';
import { StrategyModule } from './strategy/strategy.module';
import { ENV } from './config/config.constants';
import type { Env } from './config/env';
import { GLOBAL_THROTTLER, HEAVY_THROTTLER, ONE_MINUTE_MS } from './common/interfaces/throttle.constants';
import { heavyBudgetKey, isNotHeavyRoute } from './common/utils/throttle.utils';

/**
 * Root module. The validated env is provided once, globally, under the ENV token.
 * Domains:
 *   engine/       the C++ engine behind koffi (no HTTP surface of its own)
 *   market-data/  candles: source → domain Candle → flat C ABI layout
 *   integrations/ one file = one external API call (hyperliquid/POST/info/…)
 *   backtest/     POST /api/backtest — orchestrates market-data + engine
 *   strategy/     POST /api/strategy/parse — text → local AI → schema-validated rule (Voie B)
 * Every route: helmet headers (app.setup.ts) + per-IP rate limit; @HeavyRoute() adds a stricter one.
 */
@Module({})
export class AppModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [
        // in-memory store: per-process counters (one backend instance today)
        ThrottlerModule.forRoot([
          { name: GLOBAL_THROTTLER, ttl: ONE_MINUTE_MS, limit: env.RATE_LIMIT_PER_MIN },
          { name: HEAVY_THROTTLER, ttl: ONE_MINUTE_MS, limit: env.BACKTEST_RATE_LIMIT_PER_MIN, skipIf: isNotHeavyRoute,
            generateKey: heavyBudgetKey },
        ]),
        BacktestModule,
        StrategyModule,
      ],
      providers: [{ provide: ENV, useValue: env }, { provide: APP_GUARD, useClass: ThrottlerGuard }],
      exports: [ENV],
    };
  }
}
