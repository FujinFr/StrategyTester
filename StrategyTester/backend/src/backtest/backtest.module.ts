import { Module } from '@nestjs/common';
import { EngineModule } from '../engine/engine.module';
import { MarketDataModule } from '../market-data/market-data.module';
import { BacktestController } from './controllers/backtest.controller';
import { BacktestService } from './services/backtest.service';

/** POST /api/backtest — orchestrates market-data (candles) and engine (computation). */
@Module({
  imports: [EngineModule, MarketDataModule],
  controllers: [BacktestController],
  providers: [BacktestService],
})
export class BacktestModule {}
