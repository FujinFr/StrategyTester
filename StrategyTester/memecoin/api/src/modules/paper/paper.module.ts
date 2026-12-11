import { Module } from '@nestjs/common';
import { PaperController } from './controllers/paper.controller';
import { PaperRepository } from './repositories/paper.repository';
import { PaperService } from './services/paper.service';

/** Paper-trading portfolio, positions and performance (skeleton: no route yet). */
@Module({
  controllers: [PaperController],
  providers: [PaperService, PaperRepository],
})
export class PaperModule {}
