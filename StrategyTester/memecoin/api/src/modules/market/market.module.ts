import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MarketController } from './controllers/market.controller';
import { MarketHype, MarketHypeSchema } from './entities/market-hype.entity';
import { MarketRepository } from './repositories/market.repository';
import { MarketService } from './services/market.service';

/** The memecoin market as a whole, not one token (read route: /market/hype). */
@Module({
  imports: [MongooseModule.forFeature([{ name: MarketHype.name, schema: MarketHypeSchema }])],
  controllers: [MarketController],
  providers: [MarketService, MarketRepository],
})
export class MarketModule {}
