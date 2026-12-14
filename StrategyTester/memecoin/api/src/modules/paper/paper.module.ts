import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PaperController } from './controllers/paper.controller';
import { PaperPosition, PaperPositionSchema } from './entities/paper-position.entity';
import { PaperTrade, PaperTradeSchema } from './entities/paper-trade.entity';
import { PaperRepository } from './repositories/paper.repository';
import { PaperService } from './services/paper.service';

/** Paper-trading positions, their trades and the portfolio (read routes: /positions, /positions/:id, /portfolio). */
@Module({
  imports: [MongooseModule.forFeature([
    { name: PaperPosition.name, schema: PaperPositionSchema },
    { name: PaperTrade.name, schema: PaperTradeSchema },
  ])],
  controllers: [PaperController],
  providers: [PaperService, PaperRepository],
})
export class PaperModule {}
