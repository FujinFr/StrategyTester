import { Module } from '@nestjs/common';
import { WalletsController } from './controllers/wallets.controller';
import { WalletsRepository } from './repositories/wallets.repository';
import { WalletsService } from './services/wallets.service';

/** Watched wallets and their trades (skeleton: no route yet). */
@Module({
  controllers: [WalletsController],
  providers: [WalletsService, WalletsRepository],
})
export class WalletsModule {}
