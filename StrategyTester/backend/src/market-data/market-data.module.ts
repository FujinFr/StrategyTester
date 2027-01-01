import { Module } from '@nestjs/common';
import { MarketDataController } from './controllers/market-data.controller';
import { MarketDataService } from './services/market-data.service';
import { MarketRecorder } from './services/market-recorder.service';
import { FundingPagesRepository } from './repositories/funding-pages.repository';
import { FundingRepository } from './repositories/funding.repository';
import { MarketDataRepository } from './repositories/market-data.repository';
import { OpenInterestRepository } from './repositories/open-interest.repository';

/** Candles: source (repository) → domain Candle → flat C ABI layout (utils). */
@Module({
  controllers: [MarketDataController],
  providers: [MarketDataService, MarketDataRepository, FundingRepository, FundingPagesRepository, OpenInterestRepository, MarketRecorder],
  exports: [MarketDataService],
})
export class MarketDataModule {}
