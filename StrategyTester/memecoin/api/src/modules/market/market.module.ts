import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { TokensModule } from '../tokens/tokens.module';
import { MarketController } from './controllers/market.controller';
import { MarketHype, MarketHypeSchema } from './entities/market-hype.entity';
import { ReturnReport, ReturnReportSchema } from './entities/return-report.entity';
import { TokenReturn, TokenReturnSchema } from './entities/token-return.entity';
import { MarketRepository } from './repositories/market.repository';
import { MarketService } from './services/market.service';
import { MetasService } from './services/metas.service';

/** The memecoin market as a whole, not one token (read routes: /market/hype, /market/metas, /market/returns). */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: MarketHype.name, schema: MarketHypeSchema },
      { name: ReturnReport.name, schema: ReturnReportSchema },
      // never read here: registered so that its indexes exist, which the worker needs
      { name: TokenReturn.name, schema: TokenReturnSchema },
    ]),
    TokensModule,
  ],
  controllers: [MarketController],
  providers: [MarketService, MetasService, MarketRepository],
})
export class MarketModule {}
