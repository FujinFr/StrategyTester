import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TokensModule } from '../tokens/tokens.module';
import { MarketController } from './controllers/market.controller';
import { MarketHype, MarketHypeSchema } from './entities/market-hype.entity';
import { MarketRepository } from './repositories/market.repository';
import { MarketService } from './services/market.service';
import { MetasService } from './services/metas.service';

/** The memecoin market as a whole, not one token (read routes: /market/hype, /market/metas). */
@Module({
  imports: [MongooseModule.forFeature([{ name: MarketHype.name, schema: MarketHypeSchema }]), TokensModule],
  controllers: [MarketController],
  providers: [MarketService, MetasService, MarketRepository],
})
export class MarketModule {}
