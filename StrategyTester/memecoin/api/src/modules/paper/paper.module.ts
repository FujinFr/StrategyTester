import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PaperController } from './controllers/paper.controller';
import { PaperPerformance, PaperPerformanceSchema } from './entities/paper-performance.entity';
import { PaperPosition, PaperPositionSchema } from './entities/paper-position.entity';
import { PaperTrade, PaperTradeSchema } from './entities/paper-trade.entity';
import { PaperRepository } from './repositories/paper.repository';
import { PaperService } from './services/paper.service';

/** Paper-trading positions, their trades and the portfolio (read routes: /positions, /positions/:id, /portfolio, /performance). */
@Module({
  imports: [MongooseModule.forFeature([
    { name: PaperPosition.name, schema: PaperPositionSchema },
    { name: PaperTrade.name, schema: PaperTradeSchema },
    { name: PaperPerformance.name, schema: PaperPerformanceSchema },
  ])],
  controllers: [PaperController],
  providers: [PaperService, PaperRepository],
})
export class PaperModule {}
