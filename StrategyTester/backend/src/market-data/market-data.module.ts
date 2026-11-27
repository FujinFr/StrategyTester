import { Module } from '@nestjs/common';
import { MarketDataController } from './controllers/market-data.controller';
import { MarketDataService } from './services/market-data.service';
import { MarketDataRepository } from './repositories/market-data.repository';

/** Candles: source (repository) → domain Candle → flat C ABI layout (utils). */
@Module({
  controllers: [MarketDataController],
  providers: [MarketDataService, MarketDataRepository],
  exports: [MarketDataService],
})
export class MarketDataModule {}
