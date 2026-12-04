import { DynamicModule, Module } from '@nestjs/common';
import { BacktestModule } from './backtest/backtest.module';
import { StrategyModule } from './strategy/strategy.module';
import { ENV } from './config/config.constants';
import type { Env } from './config/env';

/**
 * Root module. The validated env is provided once, globally, under the ENV token.
 * Domains:
 *   engine/       the C++ engine behind koffi (no HTTP surface of its own)
 *   market-data/  candles: source → domain Candle → flat C ABI layout
 *   integrations/ one file = one external API call (hyperliquid/POST/info/…)
 *   backtest/     POST /api/backtest — orchestrates market-data + engine
 *   strategy/     POST /api/strategy/parse — text → local AI → schema-validated rule (Voie B)
 */
@Module({})
export class AppModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [BacktestModule, StrategyModule],
      providers: [{ provide: ENV, useValue: env }],
      exports: [ENV],
    };
  }
}
